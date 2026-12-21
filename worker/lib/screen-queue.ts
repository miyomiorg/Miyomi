import { and, eq, sql } from 'drizzle-orm';
import { apps, settings } from '../db/schema.ts';
import type { Bindings } from '../env';
import { createDb } from './db.ts';
import { discoverScreens } from './screen-discovery.ts';
import { project } from '../../src/utils/extensionTracking.ts';

export const reviewPrefix = 'screen-review:';
type Review = { repo: string; urls: string[]; retry?: number };

export async function screenQueue(env: Bindings) {
  const rows = await createDb(env.DB).select({
    id: apps.id, name: apps.name, repo: apps.repoUrl, site: apps.websiteUrl,
    version: apps.updatedAt, review: settings.value,
  }).from(apps).leftJoin(settings, and(eq(settings.isSensitive, true),
    eq(settings.key, sql`${reviewPrefix} || ${apps.id}`)))
    .where(and(eq(apps.status, 'approved'),
      sql`coalesce(json_array_length(${apps.metadata}, '$.screenshots'), 0) = 0`))
    .orderBy(apps.name);
  return rows.map(({ review, ...app }) => {
    const repo = project(app.repo);
    const stored = review as Review | null;
    const current = repo && stored?.repo === repo ? stored : null;
    const pending = !!repo && (!current || !!(current.retry && current.retry <= Date.now()));
    return { ...app, pending, failed: !!current?.retry, urls: current?.urls ?? [] };
  });
}

// Called from the existing schedule or in small batches from the admin queue.
// Store source references only, outside public app metadata. An app changing
// repositories automatically becomes eligible for a new check.
export async function scanScreens(env: Bindings, batch = 3) {
  const db = createDb(env.DB);
  const jobs = (await screenQueue(env)).filter(row => row.pending).slice(0, batch);
  const records = await Promise.all(jobs.map(async app => {
    const repo = project(app.repo)!;
    const value: Review = { repo, urls: [] };
    try {
      value.urls = await discoverScreens(repo);
    } catch {
      value.retry = Date.now() + 24 * 60 * 60 * 1000;
    }
    return { key: reviewPrefix + app.id, value, isSensitive: true };
  }));
  if (records.length) await db.insert(settings).values(records).onConflictDoUpdate({
    target: settings.key, set: { value: sql`excluded.value`, isSensitive: true, updatedAt: new Date().toISOString() },
  });
  return records.length;
}
