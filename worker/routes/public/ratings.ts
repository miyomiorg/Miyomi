import { and, eq, exists, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { getSignedCookie, setSignedCookie } from 'hono/cookie';
import { apps, extensions, ratings } from '../../db/schema.ts';
import { createDb } from '../../lib/db.ts';
import { clientIp, fail, ok, type AppEnv } from '../../lib/http.ts';
import { consumeLimit } from '../../lib/rate-limit.ts';
import { isTrustedOrigin } from '../../lib/security.ts';

export const ratingsRouter = new Hono<AppEnv>();

// Public card summaries only. No voter lookup or cookie is needed to browse.
for (const type of ['app', 'extension'] as const) {
  ratingsRouter.get('/' + type + 's', async (c) => {
    const table = type === 'app' ? apps : extensions;
    try {
      const rows = await createDb(c.env.DB).select({
        id: ratings.itemId,
        average: sql<number>`avg(${ratings.score})`,
        count: sql<number>`count(*)`,
        counts: sql<string>`json_array(
          sum(${ratings.score} = 1), sum(${ratings.score} = 2), sum(${ratings.score} = 3),
          sum(${ratings.score} = 4), sum(${ratings.score} = 5)
        )`.mapWith(JSON.parse),
      }).from(ratings)
        .innerJoin(table, eq(table.id, ratings.itemId))
        .where(and(eq(ratings.itemType, type), eq(table.status, 'approved')))
        .groupBy(ratings.itemId);
      return ok(c, rows);
    } catch (error) {
      console.error('[ratings] directory summaries failed', error instanceof Error ? error.name : 'Unknown error');
      return fail(c, 500, 'Ratings unavailable');
    }
  });
}

ratingsRouter.on(['GET', 'POST'], '/:type/:id', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  try {
    const { type, id } = c.req.param();
    if ((type !== 'app' && type !== 'extension') || !id || id.length > 64) {
      return fail(c, 400, 'Invalid rating target');
    }
    const writing = c.req.method === 'POST';
    const origin = c.req.header('Origin');
    const site = c.req.header('Sec-Fetch-Site');
    if ((writing && !origin) || (origin && !isTrustedOrigin(origin, c)) ||
        (site && site !== 'same-origin' && site !== 'none')) {
      return fail(c, 403, 'Invalid origin');
    }

    const { SESSION_SECRET, DB } = c.env;
    if (!SESSION_SECRET) return fail(c, 503, 'Ratings unavailable');
    const ip = clientIp(c);
    // Fixed buckets across all targets. Fail closed if D1 cannot check a limit.
    if (!await consumeLimit(DB, ip, writing ? 'ratings:write' : 'ratings:read', 60, writing ? 20 : 120)) {
      return fail(c, 429, 'Please wait before trying again.');
    }
    const url = new URL(c.req.url);
    const secure = url.protocol === 'https:';
    if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      return fail(c, 403, 'HTTPS required');
    }
    const key = 'ratings:v1:' + SESSION_SECRET;
    const cookie = secure ? '__Host-miyomi-rating' : 'miyomi-rating';
    const signed = await getSignedCookie(c, key, cookie);
    if (!signed && writing) return fail(c, 401, 'Enable cookies and reload to rate.');
    const voter = signed || crypto.randomUUID();

    const db = createDb(DB);
    const table = type === 'app' ? apps : extensions;
    const visible = and(eq(table.id, id), eq(table.status, 'approved'));
    const target = db.select({ id: table.id }).from(table).where(visible);
    const item = and(eq(ratings.itemType, type), eq(ratings.itemId, id));
    const summary = db.select({
      score: ratings.score,
      votes: sql<number>`count(*)`,
      mine: sql<number>`max(${ratings.voterId} = ${voter})`,
    }).from(ratings).where(item).groupBy(ratings.score);

    async function readOrWrite() {
      if (!writing) return db.batch([target, summary]);
      if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return fail(c, 415, 'Expected JSON');
      }
      const body = await c.req.json().catch(() => null);
      const score = body?.score;
      if (!Number.isInteger(score) || score < 0 || score > 5) {
        return fail(c, 400, 'Score must be an integer from 0 to 5');
      }
      if (!await consumeLimit(DB, voter, 'ratings:voter', 60, 12)) {
        return fail(c, 429, 'Please wait before rating again.');
      }
      // Limit new votes per listing, not ordinary browsing from a shared IP.
      // Cookie resets cannot bypass this limit. Existing voters may edit or undo.
      if (score !== 0) {
        const [prior] = await db.select({ score: ratings.score }).from(ratings)
          .where(and(item, eq(ratings.voterId, voter))).limit(1);
        if (!prior && !await consumeLimit(DB, ip, 'ratings:new:' + type + ':' + id, 3600, 5)) {
          return fail(c, 429, 'New ratings for this item are temporarily limited on this network.');
        }
      }
      // Check visibility in the mutation itself. Read back within the same D1 transaction.
      const mutation = score === 0
        ? db.delete(ratings).where(and(item, eq(ratings.voterId, voter), exists(target)))
        : db.insert(ratings).select(db.select({
          itemType: sql<string>`${type}`.as("item_type"), itemId: table.id,
          voterId: sql<string>`${voter}`.as("voter_id"), score: sql<number>`${score}`.as("score"),
        }).from(table).where(visible)).onConflictDoUpdate({
          target: [ratings.itemType, ratings.itemId, ratings.voterId],
          set: { score },
        });
      const [, targets, rows] = await db.batch([mutation, target, summary]);
      return [targets, rows] as const;
    }

    const result = await readOrWrite();
    if (result instanceof Response) return result;
    const [targets, rows] = result;
    if (!targets.length) return fail(c, 404, 'Item not found');
    if (!signed) {
      await setSignedCookie(c, cookie, voter, key, {
        secure, httpOnly: true, sameSite: 'Strict', path: '/', maxAge: 365 * 86400,
      });
    }
    const counts = [0, 0, 0, 0, 0];
    let mine = 0;
    for (const row of rows) {
      counts[row.score - 1] = row.votes;
      if (row.mine) mine = row.score;
    }
    return ok(c, { counts, mine });
  } catch (error) {
    console.error('[ratings] request failed', error instanceof Error ? error.name : 'Unknown error');
    return fail(c, 500, 'Ratings unavailable');
  }
});
