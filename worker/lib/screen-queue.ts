import { and, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { apps, settings } from '../db/schema.ts';
import type { Bindings } from '../env';
import { createDb } from './db.ts';
import { discoverScreens } from './screen-discovery.ts';
import { project } from '../../src/utils/extensionTracking.ts';

export const reviewPrefix = 'screen-review:';
type Review = { repo: string; urls: string[]; retry?: number; expanded?: boolean };

export function queueRepo(link: string | null) {
  return project(link?.replace(/\/releases\/?$/i, ''));
}

export function needsCheck(current: Review | null, website: string[]) {
  if (website.length || current?.urls.length) return false;
  if (current?.retry) return current.retry <= Date.now();
  return !current?.expanded;
}

const sitePrefix = reviewPrefix + 'site:';

// A browser can submit only public images on the app's own linked origin.
// Keep website matches separate from GitHub checks and never fetch them here.
export function websiteImages(site: string, urls: unknown, origin: string) {
  if (!Array.isArray(urls) || urls.length > 6) return [];
  try {
    const base = new URL(site);
    if (base.protocol !== 'https:' || base.origin === origin || base.port || base.username || base.password ||
        !/^[\w.-]+\.[a-z]{2,}$/i.test(base.hostname) || /\.(local|internal|localhost|lan|home|test)$/i.test(base.hostname)) return [];
    const result = new Set<string>();
    for (const value of urls) {
      if (typeof value !== 'string' || value.length > 1024) continue;
      const url = new URL(value);
      if (url.origin !== base.origin || url.username || url.password || url.protocol !== 'https:' ||
          !/\.(png|jpe?g|webp)$/i.test(url.pathname)) continue;
      result.add(url.origin + url.pathname);
    }
    return [...result];
  } catch { return []; }
}

export async function storeWebsite(env: Bindings, site: string, urls: string[]) {
  const db = createDb(env.DB);
  const rows = await db.select({ id: apps.id }).from(apps)
    .where(and(eq(apps.websiteUrl, site), eq(apps.status, 'approved'),
      sql`coalesce(json_array_length(${apps.metadata}, '$.screenshots'), 0) = 0`));
  if (!rows.length) return;
  const value = { site, urls };
  await db.insert(settings).values(rows.map(({ id }) => ({ key: sitePrefix + id, value, isSensitive: true })))
    .onConflictDoUpdate({ target: settings.key, set: { value, isSensitive: true, updatedAt: new Date().toISOString() } });
}

export async function screenQueue(env: Bindings) {
  const sites = alias(settings, 'site_review');
  const rows = await createDb(env.DB).select({
    id: apps.id, name: apps.name, repo: apps.repoUrl, site: apps.websiteUrl,
    version: apps.updatedAt, review: settings.value, website: sites.value,
  }).from(apps).leftJoin(settings, and(eq(settings.isSensitive, true),
    eq(settings.key, sql`${reviewPrefix} || ${apps.id}`)))
    .leftJoin(sites, and(eq(sites.isSensitive, true), eq(sites.key, sql`${sitePrefix} || ${apps.id}`)))
    .where(and(eq(apps.status, 'approved'),
      sql`coalesce(json_array_length(${apps.metadata}, '$.screenshots'), 0) = 0`))
    .orderBy(apps.name);
  return rows.map(({ review, website, ...app }) => {
    const saved = website as { site: string; urls: string[] } | null;
    const images = app.site && saved?.site === app.site ? saved.urls : [];
    const repo = queueRepo(app.repo);
    const stored = review as Review | null;
    const current = repo && stored?.repo === repo ? stored : null;
    const pending = !!repo && needsCheck(current, images);
    return { ...app, pending, failed: !!current?.retry, urls: current?.urls ?? [], website: images };
  });
}

// Called from the existing schedule or in small batches from the admin queue.
// Store source references only, outside public app metadata. An app changing
// repositories automatically becomes eligible for a new check.
export async function scanScreens(env: Bindings, batch = 3) {
  const db = createDb(env.DB);
  const jobs = (await screenQueue(env)).filter(row => row.pending).slice(0, batch);
  const records = await Promise.all(jobs.map(async app => {
    const repo = queueRepo(app.repo)!;
    const value: Review = { repo, urls: [], expanded: true };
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
