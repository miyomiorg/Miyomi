import { alias } from 'drizzle-orm/sqlite-core';
import { Hono } from 'hono';
import { asc, desc, eq, sql, and, ne, exists } from 'drizzle-orm';
import { adminLogs, apps, comments, extensions, readers, commentFeedback } from '../../db/schema.ts';
import { createDb } from '../../lib/db.ts';
import { available } from '../../lib/reader.ts';
import { hasResourceAccess } from '../../lib/auth.ts';
import { fail, isoNow, ok, requireResource, isUuid, pagination, type AppEnv } from '../../lib/http.ts';

// Mounted behind the standard admin session and enrolled 2FA checks.
export const moderation = new Hono<AppEnv>();
const parent = alias(comments, 'root');
const groups = ['pending', 'published', 'rejected', 'reported', 'all'];
const status = sql<string>`case when ${comments.topic}='deleted' then 'deleted' when ${comments.hidden}=0 then 'published'
  when ${comments.topic} like 'pending:%' then 'pending' else 'rejected' end`;
moderation.get('/', requireResource('comments', 'read'), async c => {
  try {
    const db = createDb(c.env.DB);
    const { offset, limit } = pagination(c, 25);
    const { group = 'pending', q, listing, reader, date, sort, report } = c.req.query();
    if (!groups.includes(group) || (date && !/^\d{4}-\d\d-\d\d$/.test(date)))
      return fail(c, 400, 'Invalid queue or date.');
    const reports = sql<number>`(select count(*) from ${commentFeedback}
      where ${commentFeedback.commentId} = ${comments.id} and ${commentFeedback.kind} = 'report')`;
    const name = sql<string>`coalesce(${apps.name}, ${extensions.name}, '')`;
    const author = sql<string>`substr(${readers.id}, 1, 8)`;
    const time = sql<string>`coalesce(${comments.editedAt}, ${comments.createdAt})`;
    const contains = (field: ReturnType<typeof sql>, value?: string) => value?.trim()
      ? sql`instr(lower(${field}), lower(${value.trim().slice(0, 100)})) > 0` : undefined;
    // Keep the unblock action reachable after a reader's last post was redacted.
    const filters = and(report === 'blocked' && group === 'all' ? undefined : ne(comments.topic, 'deleted'), contains(sql`${comments.body}`, q),
      contains(name, listing), contains(author, reader),
      date ? sql`substr(${time},1,10) = ${date}` : undefined,
      report === 'yes' ? sql`${reports}>0` : report === 'no' ? sql`${reports}=0` : undefined,
      report === 'blocked' ? eq(readers.banned, true) : undefined);
    const selected = group === 'all' ? undefined : group === 'reported' ? sql`${reports}>0` : eq(status, group);
    const [counts] = await db.select({
      all: sql<number>`count(*)`, pending: sql<number>`count(*) filter(where ${status}='pending')`,
      published: sql<number>`count(*) filter(where ${status}='published')`,
      rejected: sql<number>`count(*) filter(where ${status}='rejected')`,
      reported: sql<number>`count(*) filter(where ${reports}>0)`,
    }).from(comments).innerJoin(readers, eq(readers.id, comments.reader))
      .leftJoin(apps, eq(comments.appId, apps.id)).leftJoin(extensions, eq(comments.extensionId, extensions.id))
      .where(filters);
    const rows = await db.select({
      id: comments.id, body: comments.body, created: comments.createdAt, edited: comments.editedAt,
      topic: comments.topic, alias: author, banned: readers.banned, status, reports,
      app: sql<string>`${apps.name}`.as('app'), extension: sql<string>`${extensions.name}`.as('extension'),
      parentBody: sql<string>`${parent.body}`.as('parentBody'), parentHidden: parent.hidden,
    }).from(comments).innerJoin(readers, eq(readers.id, comments.reader))
      .leftJoin(apps, eq(comments.appId, apps.id)).leftJoin(extensions, eq(comments.extensionId, extensions.id))
      .leftJoin(parent, eq(parent.id, comments.parent)).where(and(filters, selected))
      .orderBy(sort === 'reports' ? desc(reports) : sort === 'oldest' ? asc(time) : desc(time), desc(comments.id))
      .limit(limit + 1).offset(offset);
    return ok(c, {
      items: rows.slice(0, limit).map(row => ({ ...row, topic: row.topic.replace(/^pending:/, '') })),
      counts, more: rows.length > limit, providers: available(c.env),
      canBan: ['admin', 'super_admin'].includes(c.get('role') || ''),
    });
  } catch {
    return fail(c, 503, 'Could not load comments.');
  }
});

moderation.post('/:id', requireResource('comments', 'read'), async c => {
  try {
    const id = c.req.param('id');
    const data = await c.req.json().catch(() => null);
    const action = data?.action;
    if (!isUuid(id) || !['approve', 'reject', 'delete', 'dismiss', 'ban', 'unban'].includes(action))
      return fail(c, 400, 'Unknown moderation action.');
    const ban = action === 'ban' || action === 'unban';
    if (!hasResourceAccess(c, 'comments', action === 'delete' ? 'delete' : 'write'))
      return fail(c, 403, 'Insufficient comment permissions.');
    if (ban && !['admin', 'super_admin'].includes(c.get('role') || '')) return fail(c, 403, 'Admin required.');
    const db = createDb(c.env.DB);
    const [post] = await db.select({ reader: comments.reader, topic: comments.topic, parent: comments.parent, status, edited: comments.editedAt }).from(comments)
      .where(and(eq(comments.id, id), action === 'unban' ? undefined : ne(comments.topic, 'deleted')));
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
      const approve = action === 'approve';
      if (data.status !== post.status || data.edited !== post.edited ||
          (approve && post.status === 'published') || (action === 'reject' && post.status === 'rejected'))
        return fail(c, 409, 'Comment changed. Refresh the queue.');
      const allowed = exists(db.select({ id: readers.id }).from(readers)
        .where(and(eq(readers.id, post.reader), eq(readers.banned, false))));
      const rootVisible = post.parent && exists(db.select({ id: parent.id }).from(parent)
        .where(and(eq(parent.id, post.parent), eq(parent.hidden, false))));
      const guard = and(eq(comments.id, id), eq(comments.topic, post.topic), eq(status, post.status),
        sql`${comments.editedAt} is ${post.edited}`, approve ? allowed : undefined,
        approve && rootVisible ? rootVisible : undefined);
      const mutation = db.update(comments).set(action === 'delete'
        ? { topic: 'deleted', body: 'Comment deleted.', hidden: !!post.parent, solution: false }
        : { topic: post.topic.replace(/^pending:/, ''), hidden: !approve, solution: false })
        .where(guard).returning({ id: comments.id });
      // Evaluate the same guard inside a single transaction. A stale review
      // cannot publish a later edit or leave an inaccurate audit entry.
      const audit = db.insert(adminLogs).select(db.select({
        id: sql<string>`${crypto.randomUUID()}`.as('id'), action: sql<string>`${'comment_' + action}`.as('action'),
        resourceType: sql<string>`'comment'`.as('resourceType'), resourceId: comments.id,
        resourceName: sql<string>`null`.as('resourceName'), adminId: sql<string>`${c.get('adminId')}`.as('adminId'),
        details: sql<string>`null`.as('details'), createdAt: sql<string>`${isoNow()}`.as('createdAt'),
      }).from(comments).where(guard));
      const [, changed] = await db.batch([audit, mutation]);
      if (!changed.length) return fail(c, 409, 'Check the reader, parent thread and latest edit before approving.');
    }
    return ok(c, true);
  } catch {
    return fail(c, 503, 'Could not moderate this comment.');
  }
});
