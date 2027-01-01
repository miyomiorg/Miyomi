import { and, asc, desc, eq, exists, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { Hono } from 'hono';
import { comments as posts, commentFeedback as feedback, readers } from '../../db/schema.ts';
import { available, beginLogin, currentReader, finishLogin, listing, logout } from '../../lib/reader.ts';
import { clientIp, fail, isoNow, isUuid, ok, type AppEnv } from '../../lib/http.ts';
import { createDb } from '../../lib/db.ts';
import { consumeLimit } from '../../lib/rate-limit.ts';
import { verifyTurnstile } from '../../lib/turnstile.ts';

export const discussion = new Hono<AppEnv>();
const topics = ['General', 'Question', 'Tip', 'Issue'];
const size = 10;
const child = alias(posts, 'child');

discussion.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.req.method === 'POST' && (c.req.header('origin') !== new URL(c.req.url).origin ||
      !/^application\/json(?:;|$)/i.test(c.req.header('content-type') || '')))
    return fail(c, 403, 'Invalid request origin or type.');
  await next();
});
discussion.onError((_, c) => fail(c, 503, 'Discussion is temporarily unavailable.'));
discussion.post('/login/:provider', beginLogin);
discussion.get('/callback/:provider', finishLogin);
discussion.post('/logout', logout);

discussion.get('/:type/:id', async c => {
  const { type, id } = c.req.param();
  const providers = available(c.env);
  if (!providers.length) return ok(c, { enabled: false });
  const { parent, topic, sort } = c.req.query();
  const offset = Number(c.req.query('offset') || 0);
  if (parent && !isUuid(parent) || topic && !topics.includes(topic) ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
    return fail(c, 400, 'Invalid discussion page.');
  const db = createDb(c.env.DB);
  const [path, reader] = await Promise.all([listing(c, type, id), currentReader(c)]);
  if (!path) return fail(c, 404, 'Listing unavailable.');
  const target = eq(type === 'app' ? posts.appId : posts.extensionId, id);
  // Keep a deleted root only while it anchors a published reply.
  const visible = and(target, eq(posts.hidden, false),
    sql`(${posts.topic} != 'deleted' or exists (select 1 from comments as r where r.parent = ${posts.id} and r.hidden = 0 and r.topic != 'deleted'))`);
  let canSolve = false;
  if (parent) {
    const [root] = await db.select({ reader: posts.reader, topic: posts.topic }).from(posts)
      .where(and(visible, eq(posts.id, parent), isNull(posts.parent)));
    if (!root) return fail(c, 404, 'Thread unavailable.');
    canSolve = root.reader === reader?.id && ['Question', 'Issue'].includes(root.topic);
  }
  const where = and(visible, parent ? and(eq(posts.parent, parent),
    exists(db.select({ id: child.id }).from(child).where(and(eq(child.id, parent), eq(child.hidden, false))))) : isNull(posts.parent),
    topic && !parent ? eq(posts.topic, topic) : undefined);
  const likes = sql<number>`(select count(*) from ${feedback} where ${feedback.commentId} = ${posts.id} and ${feedback.kind} = 'helpful')`;
  const order = parent ? [desc(posts.solution), desc(posts.createdAt)] :
    sort === 'new' ? [desc(posts.createdAt)] : [desc(likes), desc(posts.createdAt)];
  const mine = (kind: 'helpful' | 'report') => reader ? exists(db.select({ id: feedback.commentId }).from(feedback)
    .where(and(eq(feedback.commentId, posts.id), eq(feedback.kind, kind), eq(feedback.reader, reader.id)))) : sql`0`;
  // Never fetch all replies with a page of questions. Both levels are paginated.
  const [rows, totals] = await db.batch([
    db.select({
      id: posts.id, reader: posts.reader, body: posts.body, topic: posts.topic,
      created: posts.createdAt, edited: posts.editedAt, solution: posts.solution,
      helpful: likes.as('helpful'), liked: mine('helpful').as('liked'), reported: mine('report').as('reported'),
      replies: sql<number>`(select count(*) from ${posts} as child where child.parent = ${posts.id} and child.hidden = 0 and child.topic != 'deleted')`,
      solved: exists(db.select({ id: child.id }).from(child).where(and(
        eq(child.parent, posts.id), eq(child.solution, true), eq(child.hidden, false)))),
    }).from(posts).innerJoin(readers, eq(readers.id, posts.reader))
      .where(where).orderBy(...order, asc(posts.id)).limit(size).offset(offset),
    db.select({ total: sql<number>`count(*)` }).from(posts).where(where),
  ]);
  return ok(c, {
    enabled: true, providers, viewer: reader ? {
      provider: reader.provider, alias: reader.id.slice(0, 8), banned: reader.banned,
    } : null,
    canSolve, total: totals[0].total, size,
    items: rows.map(({ reader: author, ...item }) => ({
      ...item, liked: !!item.liked, reported: !!item.reported, solved: !!item.solved,
      alias: item.topic === 'deleted' ? '' : author.slice(0, 8),
      mine: item.topic !== 'deleted' && reader?.id === author,
    })),
  });
});

discussion.post('/:type/:id', async c => {
  const { DB } = c.env;
  const { type, id } = c.req.param();
  const reader = await currentReader(c);
  if (!reader) return fail(c, 401, 'Please sign in again.');
  if (reader.banned) return fail(c, 403, 'This account cannot participate.');
  const data = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!data || typeof data.action !== 'string') return fail(c, 400, 'Invalid request.');
  const { action, commentId } = data;
  if (!await consumeLimit(DB, clientIp(c), 'discussion:ip', 60, 60) ||
      !await consumeLimit(DB, reader.id, 'discussion:account', 60, 25))
    return fail(c, 429, 'Please slow down and try again later.');
  if (!await listing(c, type, id)) return fail(c, 404, 'Listing unavailable.');
  const db = createDb(DB);
  const target = eq(type === 'app' ? posts.appId : posts.extensionId, id);
  const visible = and(target, eq(posts.hidden, false), ne(posts.topic, 'deleted'));
  async function find(key: unknown) {
    if (typeof key !== 'string' || !isUuid(key)) return;
    const [row] = await db.select().from(posts).where(and(visible, eq(posts.id, key)));
    return row;
  }
  // New threads and replies derive their topic only from the form or parent.
  const item = action === 'create' ? undefined : await find(commentId);
  if (action !== 'create' && !item) return fail(c, 404, 'Comment unavailable.');
  const root = item?.parent ? await find(item.parent) : undefined;
  if (item?.parent && !root) {
    // Replies to a deleted question may still be edited or removed by their author.
    const [redacted] = await db.select({ id: posts.id }).from(posts)
      .where(and(target, eq(posts.hidden, false), eq(posts.id, item.parent), eq(posts.topic, 'deleted')));
    if (!redacted) return fail(c, 404, 'Thread unavailable.');
  }
  if (action === 'create' || action === 'edit') {
    if (action === 'edit' && item?.reader !== reader.id) return fail(c, 403, 'Only the author can edit.');
    const parent = action === 'create' && data.parent ? await find(data.parent) : null;
    if (action === 'create' && data.parent && (!parent || parent.parent)) return fail(c, 404, 'Thread unavailable.');
    const topic = item?.topic ?? (parent ? 'Reply' : data.topic);
    const body = typeof data.body === 'string' ? data.body.trim().normalize('NFC') : '';
    if (!/[^\p{C}\p{Z}]/u.test(body) || body.length > 600 ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(body) ||
        typeof topic !== 'string' || (!parent && !item?.parent && !topics.includes(topic)))
      return fail(c, 400, 'Choose a topic and write 1–600 characters.');
    if (!await consumeLimit(DB, reader.id, 'discussion:text', 600, 8))
      return fail(c, 429, 'You’ve reached the posting limit. Try again in a few minutes.');
    if (typeof data.token !== 'string' || !await verifyTurnstile(c, data.token, 'discussion'))
      return fail(c, 403, 'Please complete the spam check again.');
    const normalized = body.toLowerCase().replace(/\s+/g, ' ');
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    const key = btoa(String.fromCharCode(...new Uint8Array(hash)));
    if (!await consumeLimit(DB, reader.id, 'discussion:repeat:' + key, 300, 1))
      return fail(c, 429, 'You just posted this message.');
    // Hidden is the publication gate even for older readers of the database.
    // Only server-validated topics receive this marker. Old hidden posts stay rejected.
    const review = { hidden: true, topic: 'pending:' + topic, body };
    const allowed = exists(db.select({ id: readers.id }).from(readers)
      .where(and(eq(readers.id, reader.id), eq(readers.banned, false))));
    if (action === 'edit') {
      const changed = await db.update(posts).set({ ...review, editedAt: isoNow(), solution: false })
        .where(and(visible, allowed, eq(posts.id, item.id), eq(posts.reader, reader.id),
          sql`${posts.editedAt} is ${item.editedAt}`)).returning({ id: posts.id });
      return changed.length ? ok(c, { pending: true }) : fail(c, 409, 'This comment changed. Refresh to continue.');
    }
    const validParent = parent && exists(db.select({ id: posts.id }).from(posts)
      .where(and(visible, eq(posts.id, parent.id), isNull(posts.parent))));
    const inserted = await db.insert(posts).select(db.select({
      id: sql<string>`${crypto.randomUUID()}`.as('id'),
      appId: sql<string>`${type === 'app' ? id : null}`.as('appId'), extensionId: sql<string>`${type === 'extension' ? id : null}`.as('extensionId'),
      reader: readers.id, parent: sql<string>`${parent?.id ?? null}`.as('parent'),
      topic: sql<string>`${review.topic}`.as('topic'), body: sql<string>`${body}`.as('body'), hidden: sql<boolean>`1`.as('hidden'),
      solution: sql<boolean>`0`.as('solution'), createdAt: sql<string>`${isoNow()}`.as('createdAt'), editedAt: sql<string>`null`.as('editedAt'),
    }).from(readers).where(and(eq(readers.id, reader.id), eq(readers.banned, false), validParent || undefined)))
      .returning({ id: posts.id });
    return inserted.length ? ok(c, { pending: true }, 201) : fail(c, 409, 'Thread or reader changed. Refresh to continue.');
  }
  if (action === 'delete' && item.reader === reader.id) {
    // Redact the author's text without destroying anybody else's replies.
    await db.batch([
      db.update(posts).set({ topic: 'deleted', body: 'Comment deleted.', solution: false })
        .where(and(eq(posts.id, item.id), eq(posts.reader, reader.id))),
      db.delete(posts).where(and(eq(posts.id, item.id), eq(posts.topic, 'deleted'),
        sql`not exists (select 1 from ${posts} as child where child.parent = ${item.id})`)),
    ]);
    // Remove an empty tombstone once the final visible or hidden reply is gone.
    if (item.parent && !root) {
      await db.delete(posts).where(and(eq(posts.id, item.parent), eq(posts.topic, 'deleted'),
        sql`not exists (select 1 from ${posts} as child where child.parent = ${item.parent})`));
    }
    return ok(c, true);
  }
  if (action === 'solution' && root?.reader === reader.id && item.reader !== reader.id &&
      ['Question', 'Issue'].includes(root.topic) && typeof data.value === 'boolean') {
    await db.batch([
      db.update(posts).set({ solution: false }).where(eq(posts.parent, root.id)),
      db.update(posts).set({ solution: data.value }).where(and(visible, eq(posts.id, item.id))),
    ]);
    return ok(c, true);
  }
  if ((action === 'helpful' || action === 'report') && item.reader !== reader.id) {
    if (action === 'report' && !await consumeLimit(DB, reader.id, 'discussion:reports', 3600, 10))
      return fail(c, 429, 'Report limit reached.');
    if (action === 'helpful' && data.value === false) {
      await db.delete(feedback).where(and(eq(feedback.reader, reader.id),
        eq(feedback.commentId, item.id), eq(feedback.kind, 'helpful')));
    } else {
      await db.insert(feedback).values({ reader: reader.id, commentId: item.id, kind: action }).onConflictDoNothing();
    }
    return ok(c, true);
  }
  return fail(c, 403, 'Action unavailable.');
});
