import { afterEach, expect, it, vi } from 'vitest';
import { releaseIndex, withRelease } from '../worker/lib/app-releases';

const origin = 'https://example.test';
const app = { repoUrl: 'https://github.com/Example/Reader', lastReleaseDate: null };
const release = {
  tag_name: 'v2.1', published_at: '2026-12-13', html_url: 'https://github.com/Example/Reader/releases/tag/v2.1',
};

function fixture() {
  let stored: Response | undefined;
  const cache = {
    match: async () => stored?.clone(),
    put: async (_key: Request, response: Response) => { stored = response; },
  };
  vi.stubGlobal('caches', { open: async () => cache });
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(release))
    .mockResolvedValueOnce(Response.json([{ assets: [{ download_count: 900 }, { download_count: 49 }] }]));
  vi.stubGlobal('fetch', fetch);
  const tasks: Promise<void>[] = [];
  return { fetch, tasks, defer: (work: Promise<void>) => tasks.push(work) };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('refreshes approved GitHub releases in the background and keeps a good snapshot on failure', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { fetch, defer, tasks } = fixture();
  const cold = await releaseIndex(origin, app.repoUrl, defer);
  expect(withRelease(app, cold)).toEqual(app);
  await Promise.all(tasks);
  const warm = await releaseIndex(origin, app.repoUrl, defer);
  expect(withRelease(app, warm)).toMatchObject({ githubRelease: { version: 'v2.1', downloads: 949 } });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][0]).toBe('https://api.github.com/repos/example/reader/releases/latest');
  expect(withRelease({ ...app, lastReleaseDate: '2026-12-14' }, warm)).not.toHaveProperty('githubRelease');
  expect(withRelease({ ...app, repoUrl: 'https://github.com/example/other' }, warm)).not.toHaveProperty('githubRelease');
  vi.setSystemTime(Date.now() + 3_600_001);
  fetch.mockResolvedValueOnce(new Response('', { status: 429 }));
  await releaseIndex(origin, app.repoUrl, defer);
  await Promise.all(tasks);
  expect(withRelease(app, await releaseIndex(origin))).toMatchObject({ githubRelease: { downloads: 949 } });
  vi.setSystemTime(Date.now() + 86_400_000);
  expect(withRelease(app, await releaseIndex(origin))).toEqual(app);
});

it('never fetches third-party hosts or follows arbitrary redirects', async () => {
  const { fetch, defer, tasks } = fixture();
  await releaseIndex(origin, 'https://example.org/user/repo', defer);
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockReset().mockResolvedValueOnce(new Response(null, { status: 302 }));
  await releaseIndex(origin, app.repoUrl, defer);
  await Promise.all(tasks);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].redirect).toBe('manual');
  expect(withRelease(app, await releaseIndex(origin))).toEqual(app);
});
