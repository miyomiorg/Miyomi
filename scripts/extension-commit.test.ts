// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useGitHubLastCommit } from '../src/hooks/useGitHubLastCommit';

const date = '2026-05-21T07:45:00Z';
const head = { sha: 'a'.repeat(40), commit: { committer: { date }, author: { date: '2024-01-01T00:00:00Z' } } };
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

function Probe({ url }: { url: string }) {
  const { commit, loading } = useGitHubLastCommit(url);
  return createElement('span', null, loading ? 'loading' : commit ? commit.url + ' ' + commit.date : 'fallback');
}

async function show(url: string) {
  await act(async () => root.render(createElement(Probe, { url })));
}

it('uses the source HEAD committer date and reuses cached results for the same repository', async () => {
  const fetcher = vi.fn(async () => Response.json([head]));
  vi.stubGlobal('fetch', fetcher);
  await show('https://github.com/example/source.git/');
  expect(container.textContent).toBe('https://github.com/example/source/commit/' + head.sha + ' ' + date);
  await show('https://gitlab.com/example/source');
  expect(container.textContent).toBe('fallback');
  await show('example/source');
  expect(fetcher).toHaveBeenCalledExactlyOnceWith('https://api.github.com/repos/example/source/commits?per_page=1', expect.anything());
});

it('ignores a slow response after switching to a different listing', async () => {
  let finish!: (result: Response) => void;
  const slow = new Promise<Response>(resolve => { finish = resolve; });
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(slow).mockResolvedValueOnce(Response.json([head])));
  await show('owner/first');
  await show('owner/second');
  await act(async () => finish(Response.json([head])));
  expect(container.textContent).toContain('/owner/second/commit/');
});

it('falls back without displaying a previous date when GitHub fails or has no valid commit', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json([head]))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json([{ ...head, commit: { committer: { date: 'bad' } } }])));
  await show('owner/first');
  await show('owner/limited');
  expect(container.textContent).toBe('fallback');
  await show('owner/malformed');
  expect(container.textContent).toBe('fallback');
});
