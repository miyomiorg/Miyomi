import { Hono } from 'hono';
import { desc, eq, sql, and, ne, exists } from 'drizzle-orm';
import { adminLogs, apps, comments, extensions, readers, commentFeedback } from '../../db/schema.ts';
import { createDb } from '../../lib/db.ts';
import { available } from '../../lib/reader.ts';
import { fail, isoNow, ok, requireResource, isUuid, pagination, type AppEnv } from '../../lib/http.ts';

// Mounted behind the standard admin session and enrolled 2FA checks.
export const moderation = new Hono<AppEnv>();
moderation.get('/', requireResource('reports', 'read'), async c => {
  try {
    const db = createDb(c.env.DB);
    const { offset, limit } = pagination(c, 25);
    const group = c.req.query('group') || 'reported';
    const reports = and(eq(commentFeedback.kind, 'report'), eq(commentFeedback.commentId, comments.id));
    const where = and(ne(comments.topic, 'deleted'),
      group === 'reported' ? exists(db.select({ id: commentFeedback.commentId }).from(commentFeedback).where(reports)) :
      group === 'hidden' ? eq(comments.hidden, true) : group === 'banned' ? eq(readers.banned, true) : undefined);
    const rows = await db.select({
      id: comments.id, body: comments.body, created: comments.createdAt, topic: comments.topic,
      alias: sql<string>`substr(${readers.id}, 1, 8)`, banned: readers.banned, hidden: comments.hidden,
      app: sql<string>`${apps.name}`.as('app'), extension: sql<string>`${extensions.name}`.as('extension'),
      reports: sql<number>`(select count(*) from ${commentFeedback} where ${reports})`,
    }).from(comments).innerJoin(readers, eq(readers.id, comments.reader))
      .leftJoin(apps, eq(comments.appId, apps.id)).leftJoin(extensions, eq(comments.extensionId, extensions.id))
      .where(where).orderBy(desc(comments.createdAt), desc(comments.id)).limit(limit + 1).offset(offset);
    return ok(c, {
      items: rows.slice(0, limit), more: rows.length > limit, providers: available(c.env),
      canBan: c.get('role') !== 'moderator',
    });
  } catch {
    return fail(c, 503, 'Could not load comments.');
  }
});

moderation.post('/:id', requireResource('reports', 'write'), async c => {
  try {
    const id = c.req.param('id');
    const data = await c.req.json().catch(() => null);
    const action = data?.action;
    if (!isUuid(id) || !['hide', 'restore', 'dismiss', 'ban', 'unban'].includes(action))
      return fail(c, 400, 'Unknown moderation action.');
    const ban = action === 'ban' || action === 'unban';
    if (ban && !['admin', 'super_admin'].includes(c.get('role') || '')) return fail(c, 403, 'Admin required.');
    const db = createDb(c.env.DB);
    const [post] = await db.select({ reader: comments.reader }).from(comments)
      .where(and(eq(comments.id, id), ne(comments.topic, 'deleted')));
    if (!post) return fail(c, 404, 'Comment no longer available.');
    const log = db.insert(adminLogs).values({
      id: crypto.randomUUID(), action: 'comment_' + action, resourceType: 'comment',
      resourceId: id, adminId: c.get('adminId'), createdAt: isoNow(),
    });
    const dismiss = db.delete(commentFeedback).where(and(
      eq(commentFeedback.commentId, id), eq(commentFeedback.kind, 'report')));
    if (ban) {
      await db.batch([db.update(readers).set({ banned: action === 'ban' }).where(eq(readers.id, post.reader)), log]);
    } else if (action === 'dismiss') {
      await db.batch([dismiss, log]);
    } else {
      await db.batch([db.update(comments).set({ hidden: action === 'hide', solution: false })
        .where(eq(comments.id, id)), dismiss, log]);
    }
    return ok(c, true);
  } catch {
    return fail(c, 503, 'Could not moderate this comment.');
  }
});
