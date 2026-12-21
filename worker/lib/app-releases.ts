import { project } from '../../src/utils/extensionTracking.ts';

type Snapshot = { version: string; date: string; downloads: number; url: string };
type Entry = { repo: string; attempted: number; checked?: number; data?: Snapshot };
type Index = Entry[];
const HOUR = 3_600_000;
const pending = new Set<string>();

// Fetch only public releases on an approved GitHub repository. Never forward
// request headers, follow redirects or treat a partial download sum as a total.
async function readRelease(repo: string): Promise<Snapshot | undefined> {
  const signal = AbortSignal.timeout(6000);
  const get = (path: string) => fetch('https://api.github.com/repos/' + repo + '/releases' + path, {
    signal, redirect: 'manual', headers: { 'User-Agent': 'Miyomi-App-Releases', Accept: 'application/vnd.github+json' },
  });
  const response = await get('/latest');
  if (!response.ok) return;
  const release = await response.json<{ tag_name: string; published_at: string; html_url: string; draft: boolean; prerelease: boolean }>();
  if (release.draft || release.prerelease || typeof release.tag_name !== 'string' ||
      !release.tag_name || release.tag_name.length > 120 || !Number.isFinite(Date.parse(release.published_at)) ||
      typeof release.html_url !== 'string' || !release.html_url.toLowerCase().startsWith('https://github.com/' + repo + '/releases/tag/')) return;

  let downloads = 0;
  for (let page = 1; page <= 4; page++) {
    const result = await get('?per_page=100&page=' + page);
    if (!result.ok) return;
    const batch = await result.json<{ draft: boolean; assets: { download_count: number }[] }[]>();
    if (!Array.isArray(batch) || !batch.length) return;
    for (const item of batch) {
      if (item.draft) continue;
      for (const asset of item.assets) {
        if (!Number.isSafeInteger(asset.download_count) || asset.download_count < 0) return;
        downloads += asset.download_count;
      }
    }
    if (batch.length < 100 || !result.headers.get('link')?.includes('rel="next"')) {
      return { version: release.tag_name, date: release.published_at, url: release.html_url, downloads };
    }
  }
}

// One small index per edge, not a cache read per card. A missed update
// (e.g. concurrent writes on different isolates) falls back to normal reads.
export async function releaseIndex(origin: string, requestedRepo?: string | null, defer?: (work: Promise<void>) => void) {
  const key = new Request(new URL('/_miyomi/app-releases-v1', origin));
  const cache = await caches.open('app-releases-v1');
  async function read(): Promise<Index> {
    const hit = await cache.match(key);
    return hit ? hit.json<Index>() : [];
  }
  const rows = await read();
  const now = Date.now();
  const repo = project(requestedRepo)?.toLowerCase();
  if (repo && defer && !pending.has(repo)) {
    const previous = rows.find(r => r.repo === repo);
    const interval = previous?.checked === previous?.attempted ? HOUR : HOUR / 4;
    if (!previous || now - previous.attempted >= interval) {
      pending.add(repo);
      const refresh = async () => {
        const data = await readRelease(repo).catch(() => undefined);
        const next = { ...previous, repo, attempted: now, ...(data && { checked: now, data }) };
        const current = await read();
        const updated = [next, ...current.filter(r => r.repo !== repo)].slice(0, 400);
        await cache.put(key, Response.json(updated, { headers: { 'Cache-Control': 'public, max-age=86400' } }));
      };
      defer(refresh().catch(() => console.warn('[apps] Release refresh unavailable')).finally(() => pending.delete(repo)));
    }
  }
  return new Map(rows.filter(r => r.data && r.checked && now - r.checked < 24 * HOUR).map(r => [r.repo, r]));
}

export function withRelease<T extends { repoUrl: string | null; lastReleaseDate: string | null }>(
  row: T, index?: Awaited<ReturnType<typeof releaseIndex>>,
): T & { githubRelease?: Snapshot & { checked: number } } {
  const entry = index?.get(project(row.repoUrl)?.toLowerCase() ?? '');
  if (!entry?.data || Date.parse(row.lastReleaseDate ?? '') > Date.parse(entry.data.date)) return row;
  return { ...row, githubRelease: { ...entry.data, checked: entry.checked } };
}
