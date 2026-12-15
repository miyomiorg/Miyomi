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

async function upstream(request: string, source: UpdateSource) {
  const options: RequestInit = {
    headers: { 'User-Agent': 'Miyomi-Extension-Updates', Accept: 'application/vnd.github+json' },
    redirect: 'manual', signal: AbortSignal.timeout(6000),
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
  const previous = await db.select({ key: extensionUpdates.source, time: extensionUpdates.attemptedAt }).from(extensionUpdates);
  const times = new Map(previous.map(row => [row.key, row.time]));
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

export async function verifiedUpdate(db: ReturnType<typeof createDb>, row: Row): Promise<ExtensionUpdate | null> {
  const target = tracking(row);
  if (!target) return null;
  // The source key changes immediately when an admin switches the feed.
  const [record] = await db.select().from(extensionUpdates).where(eq(extensionUpdates.source, target.request)).limit(1);
  if (!record?.checkedAt || !record.reference || !record.publishedAt ||
      Date.now() - record.checkedAt > 7 * 86_400_000) return null;
  return { kind: target.source.kind, date: record.publishedAt, url: record.reference, checked: record.checkedAt };
}
