import { eq, lt } from 'drizzle-orm';
import type { Bindings } from '../env';
import { extensions, extensionUpdates } from '../db/schema.ts';
import { createDb } from './db.ts';
import { cleanInstallMetadata } from './sanitize.ts';
import { updateSource, type ExtensionUpdate, type UpdateSource } from '../../src/utils/extensionTracking.ts';

type Row = Pick<typeof extensions.$inferSelect, 'repoUrl' | 'metadata' | 'manualUrl' | 'autoUrl'>;

function tracking(row: Row) {
  const { fields, links } = cleanInstallMetadata(row.metadata);
  if (fields.dev_status && fields.dev_status !== 'active') return;
  const source = updateSource({
    mode: fields.update_mode, catalogue: fields.catalogue_url, repo: row.repoUrl,
    installs: [...links.map(link => link.url), row.manualUrl, row.autoUrl],
  });
  if (!source) return;
  const base = 'https://api.github.com/repos/' + source.repo;
  const request = source.kind === 'release' ? base + '/releases/latest'
    : source.kind === 'catalogue' ? base + '/commits?sha=' + source.branch + '&path=' + source.path + '&per_page=1'
    : base + '/commits?per_page=1';
  return { source, request };
}

async function upstream(request: string, source: UpdateSource, timeout = 6000) {
  const options: RequestInit = {
    headers: { 'User-Agent': 'Miyomi-Extension-Updates', Accept: 'application/vnd.github+json' },
    redirect: 'manual', signal: AbortSignal.timeout(timeout),
  };
  let response = await fetch(request, options);
  // Transferred repositories (including Yuzono) redirect to the numeric API.
  if ([301, 302, 307, 308].includes(response.status)) {
    const redirect = new URL(response.headers.get('Location') || '', request);
    await response.body?.cancel();
    if (redirect.origin !== 'https://api.github.com' || redirect.username || redirect.password ||
        !/^\/repositories\/\d+\/(?:commits|releases\/latest)$/.test(redirect.pathname)) return;
    redirect.search = new URL(request).search;
    response = await fetch(redirect, options);
  }
  if (response.status === 403 || response.status === 429) {
    await response.body?.cancel();
    return 'limited';
  }
  if (!response.ok) {
    await response.body?.cancel();
    return;
  }
  const release = source.kind === 'release';
  const body = await response.json<any>();
  const item = release ? body : body?.[0];
  const date = release ? item?.published_at : item?.commit?.committer?.date;
  if (typeof date !== 'string' || !Number.isFinite(Date.parse(date)) || Date.parse(date) > Date.now() + 60_000) return;
  if (release && (item.draft || item.prerelease)) return;
  const url = item.html_url;
  if (typeof url !== 'string' || !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\//.test(url)) return;
  if (release ? !url.includes('/releases/tag/') : !/\/commit\/[a-f0-9]{40}$/i.test(url)) return;
  return { publishedAt: date, reference: url, checkedAt: Date.now() };
}

// Limit unauthenticated API calls and Worker subrequests. Rotate the oldest
// checks first and share a single fetch for all listings with the same source.
export async function refreshExtensionUpdates(env: Bindings) {
  const db = createDb(env.DB);
  const rows = await db.select({
    repoUrl: extensions.repoUrl, metadata: extensions.metadata,
    manualUrl: extensions.manualUrl, autoUrl: extensions.autoUrl,
  }).from(extensions).where(eq(extensions.status, 'approved'));
  const previous = await db.select({ key: extensionUpdates.source, time: extensionUpdates.attemptedAt }).from(extensionUpdates)
    .catch(error => {
      if (!missingHistory(error)) throw error;
      console.warn('[extensions] Apply migration 0010 for scheduled date checks. Using on-demand checks.');
      return null;
    });
  if (!previous) return;
  const times = new Map<string, number>(previous.map(row => [row.key, row.time] as const));
  const queue = new Map<string, UpdateSource>();
  for (const row of rows) {
    const target = tracking(row);
    if (target) queue.set(target.request, target.source);
  }
  const now = Date.now();
  const age = (key: string) => times.get(key) ?? 0;
  const due = [...queue].filter(([key]) => now - age(key) >= 29 * 60_000)
    .sort(([a], [b]) => age(a) - age(b)).slice(0, 15);
  for (const [key, source] of due) {
    // A transient failure updates only the retry order, never the last good date.
    const result = await upstream(key, source).catch(() => undefined);
    const changes = { attemptedAt: now, ...(result === 'limited' ? {} : result) };
    await db.insert(extensionUpdates).values({ source: key, ...changes })
      .onConflictDoUpdate({ target: extensionUpdates.source, set: changes });
    if (result === 'limited') break;
  }
  await db.delete(extensionUpdates).where(lt(extensionUpdates.attemptedAt, now - 30 * 86_400_000));
}

// Drizzle can wrap D1's SQLite error. Only tolerate a pending tracking
// migration, never hide unrelated database failures from the scheduler.
function missingHistory(error: unknown) {
  for (let i = 0; error instanceof Error && i < 4; i++, error = error.cause) {
    if (/no such table: (?:main\.)?extension_updates\b/i.test(error.message)) return true;
  }
  return false;
}

type Target = NonNullable<ReturnType<typeof tracking>>;

// Cache only a validated public result (or a short negative result). The
// key includes the full source, so changing a listing's file takes effect
// immediately. Never pass viewer headers or a user-supplied URL upstream.
async function edgeUpdate(target: Target, origin: string): Promise<ExtensionUpdate | null> {
  const cache = await caches.open('extension-dates-v1');
  const url = new URL('/_miyomi/extension-date', origin);
  url.searchParams.set('source', target.request);
  const key = new Request(url);
  const hit = await cache.match(key);
  if (hit) return hit.json<ExtensionUpdate | null>();

  const result = await upstream(target.request, target.source, 1800).catch(() => undefined);
  const update = result && result !== 'limited' ? {
    kind: target.source.kind, date: result.publishedAt, url: result.reference, checked: result.checkedAt,
  } : null;
  const ttl = update ? 3600 : 900;
  await cache.put(key, Response.json(update, {
    headers: { 'Cache-Control': 'public, max-age=' + ttl },
  })).catch(() => console.warn('[extensions] date cache write failed'));
  return update;
}

export async function verifiedUpdate(db: ReturnType<typeof createDb>, row: Row, origin?: string): Promise<ExtensionUpdate | null> {
  const target = tracking(row);
  if (!target) return null;
  const [record] = await db.select().from(extensionUpdates)
    .where(eq(extensionUpdates.source, target.request)).limit(1)
    .catch(error => {
      if (!missingHistory(error)) throw error;
      return [];
    });
  if (record?.checkedAt && record.reference && record.publishedAt &&
      Date.now() - record.checkedAt <= 7 * 86_400_000) {
    return { kind: target.source.kind, date: record.publishedAt, url: record.reference, checked: record.checkedAt };
  }
  // Avoid repeating a check the scheduled job has just attempted.
  if (!origin || typeof caches === 'undefined' ||
      (record && Date.now() - record.attemptedAt < 15 * 60_000)) return null;
  return edgeUpdate(target, origin);
}
