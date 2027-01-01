import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from './http.ts';
import { triggerCount } from './catalog-fields.ts';

// D1 executes a batch in a single transaction. No other request can observe or
// reuse this actor. A failed trigger or revoked session rolls back the batch.
export function auditBatch(c: Context<AppEnv>, statements: D1PreparedStatement[], source?: number, db = c.env.DB, requestId = crypto.randomUUID()) {
  const operation = source ? 'restore' : c.req.method === 'DELETE' ? 'delete'
    : c.req.path.endsWith('/approve') ? 'approve' : 'edit';
  const start = db.prepare(`INSERT INTO catalog_context(slot,actor,request_id,operation,source,icon,archive)
    VALUES (1,(SELECT id FROM admins WHERE id=? AND is_active=1 AND session_version=?
      AND totp_secret IS NOT NULL AND EXISTS (SELECT 1 FROM user_roles WHERE user_id=admins.id AND role=?)
      AND (SELECT count(*) FROM sqlite_master WHERE type='trigger' AND name GLOB 'audit_*')=?),
      ?,?,?,?,?)`).bind(c.get('adminId')!, c.get('admin')!.sessionVersion, c.get('role')!,
        triggerCount, requestId, operation, source ?? null,
        c.get('catalogLogo')?.icon ?? null, c.get('catalogLogo')?.archive ?? null);
  return db.batch([start, ...statements, db.prepare('DELETE FROM catalog_context WHERE slot=1').bind()])
    .then(rows => rows.slice(1,-1));
}

// Preserve Drizzle's SELECT and RETURNING interfaces. The triggers themselves
// reject unwrapped catalog writes, including writes from future admin routes.
export const catalogAudit: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!/^\/api\/admin\/(apps|extensions|guides|blog|groups|app-screens|submissions|suggestions|themes|notices|faqs|contributors)(\/|$)/.test(c.req.path)
      || ['GET','HEAD','OPTIONS'].includes(c.req.method)) return next();
  const original = c.env;
  const db = original.DB;
  const statements = new WeakMap<D1PreparedStatement,D1PreparedStatement>();
  const requestId = crypto.randomUUID();
  const execute = (items: D1PreparedStatement[]) => auditBatch(c, items, undefined, db, requestId);
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const one = async () => (await execute([statement]))[0];
    const wrapped = {
      bind: (...args: unknown[]) => wrap(statement.bind(...args)),
      run: one, all: one,
      raw: async () => (await one()).results.map(row => Object.values(row as object)),
    } as unknown as D1PreparedStatement;
    statements.set(wrapped, statement);
    return wrapped;
  };
  const audited = {
    prepare(query: string) {
      const stmt = db.prepare(query);
      return /^\s*(insert|update|delete|replace)\b/i.test(query) ? wrap(stmt) : stmt;
    },
    batch: (items: D1PreparedStatement[]) => items.some(item => statements.has(item))
      ? execute(items.map(item => statements.get(item) ?? item)) : db.batch(items),
  } as D1Database;
  c.env = { ...original, DB: audited };
  try { await next(); } finally { c.env = original; }
};
