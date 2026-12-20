import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { readingMinutes } from '../../lib/text.ts';
import { Hono } from 'hono';
import { createDb } from '../../lib/db.ts';
import { fail, isUuid, ok, type AppEnv } from '../../lib/http.ts';
import { readingPrefix, readingRecord } from '../../lib/blog-reading.ts';
import { blogPosts, settings } from '../../db/schema.ts';

export const blogRouter = new Hono<AppEnv>();
const readingJoin = eq(settings.key, sql`${readingPrefix} || ${blogPosts.id}`);

/**
 * GET /api/blog — published posts, most recent first.
 * ?pinned=1 puts pinned posts first (pinned, then date desc).
 */
blogRouter.get('/', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const { id, title, slug, excerpt, category, tags, thumbnailUrl, thumbnailAlt,
      views, isPinned, publishedAt, createdAt, updatedAt } = blogPosts;
    const rows = await db
      .select({ id, title, slug, excerpt, category, tags, thumbnailUrl, thumbnailAlt,
        views, isPinned, publishedAt, createdAt, updatedAt, minutes: settings.value })
      .from(blogPosts)
      .leftJoin(settings, readingJoin)
      .where(eq(blogPosts.status, 'published'))
      .orderBy(desc(isPinned), desc(publishedAt), desc(createdAt));

    // Older posts predate save-time estimates. Read only missing bodies once,
    // in bounded chunks. A racing edit always wins over this derived cache.
    const missing = rows.filter(row => row.minutes === null);
    for (let i = 0; i < missing.length; i += 20) {
      const batch = missing.slice(i, i + 20);
      const legacy = await db.select({ id, content: blogPosts.content }).from(blogPosts)
        .where(and(eq(blogPosts.status, 'published'), inArray(id, batch.map(row => row.id))));
      const records = legacy.map(post => readingRecord(post.id, post.content));
      if (!records.length) continue;
      for (const row of batch) row.minutes = records.find(r => r.key === readingPrefix + row.id)?.value;
      await db.insert(settings).values(records).onConflictDoNothing().catch(() => {
        console.warn('[blog] Could not cache legacy reading times');
      });
    }
    return ok(c, rows.map(({ minutes, ...post }) => ({
      ...post,
      // Rows created before the counter existed can have NULL views; keep the
      // public shape numeric so cards can always format it.
      views: post.views ?? 0,
      isPinned: post.isPinned ?? false,
      readingMinutes: typeof minutes === 'number' && minutes > 0 ? minutes : 1,
    })));
  } catch (error) {
    console.error('[blog] list failed:', error);
    return fail(c, 500, 'Failed to fetch blog posts');
  }
});

const postCond = (ref: string) =>
  and(eq(blogPosts.status, 'published'), isUuid(ref) ? or(eq(blogPosts.id, ref), eq(blogPosts.slug, ref)) : eq(blogPosts.slug, ref));

/**
 * GET /api/blog/:idOrSlug — one published post. Read-only so it can be
 * edge-cached and served by read replicas; views are counted separately via
 * POST /api/blog/:idOrSlug/view.
 */
blogRouter.get('/:idOrSlug', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const [row] = await db.select({ post: blogPosts, minutes: settings.value })
      .from(blogPosts).leftJoin(settings, readingJoin)
      .where(postCond(c.req.param('idOrSlug'))).limit(1);
    if (!row) return fail(c, 404, 'Blog post not found');
    const { post, minutes } = row;
    return ok(c, { ...post, views: post.views ?? 0,
      readingMinutes: typeof minutes === 'number' && minutes > 0 ? minutes : readingMinutes(post.content),
    });
  } catch (error) {
    console.error('[blog] get failed:', error);
    return fail(c, 500, 'Failed to fetch blog post');
  }
});

/** POST /api/blog/:idOrSlug/view — count one view (the SPA sends it once per session per post). */
blogRouter.post('/:idOrSlug/view', async (c) => {
  try {
    const ref = c.req.param('idOrSlug');
    if (ref.length > 200) return fail(c, 400, 'Invalid post reference');
    const db = createDb(c.env.DB);
    const [row] = await db
      .update(blogPosts)
      .set({ views: sql`(COALESCE(${blogPosts.views}, 0) + 1)` })
      .where(postCond(ref))
      .returning({ views: blogPosts.views });
    if (!row) return fail(c, 404, 'Blog post not found');
    return ok(c, { views: row.views ?? 0 });
  } catch (error) {
    console.error('[blog] view failed:', error);
    return fail(c, 500, 'Failed to record view');
  }
});
