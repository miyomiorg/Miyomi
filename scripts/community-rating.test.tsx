// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useGitHubRelease } from '../src/hooks/useGitHubRelease';
import { CommunityRating } from '../src/components/CommunityRating';
import { CacheManager } from '../src/utils/cache';
import { appScoresKey, ratingsApi } from '../src/services/api/ratings';
import { contentPayload } from '../src/services/api/contentPayload';
import { prepareAppPayload, prepareExtensionPayload } from '../worker/routes/admin/content';

let root: Root;
let el: HTMLDivElement;
const target = { type: 'app', id: 'test' } as const;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(counts: number[], mine = 0) {
  vi.spyOn(ratingsApi, 'get').mockResolvedValue({ counts, mine });
  await act(async () => root.render(createElement(CommunityRating, target)));
}

it.each([
  [[0, 0, 0, 0, 9], undefined],
  [[1, 0, 2, 3, 4], 'Positive'],
  [[0, 0, 10, 0, 0], 'Mixed'],
  [[4, 0, 0, 3, 3], 'Mixed'],
  [[4, 3, 1, 1, 1], 'Negative'],
] as const)('labels %j only after ten votes', async (counts, label) => {
  await render([...counts]);
  expect(el.querySelector('.cr-line strong')?.textContent).toBe(label);
  const groups = el.querySelectorAll('.cr-breakdown span');
  expect(Array.from(groups, group => group.textContent)).toEqual([
    'Positive ' + (counts[3] + counts[4]), 'Mixed ' + counts[2], 'Negative ' + (counts[0] + counts[1]),
  ]);
  expect(groups[0].closest('details')).toBeNull();
});

it('shows no verdict or empty distribution before the first vote', async () => {
  await render([0, 0, 0, 0, 0]);
  expect(el.textContent).toContain('No ratings yet');
  expect(el.querySelector('.cr-breakdown')).toBeNull();
  expect(el.querySelectorAll('input')).toHaveLength(5);
});

it('shows the directory breakdown immediately but waits for the private vote before enabling stars', async () => {
  CacheManager.set(appScoresKey, [{ id: target.id, average: 4.5, count: 2, counts: [0, 0, 0, 1, 1] }]);
  let finish!: (data: { counts: number[]; mine: number }) => void;
  vi.spyOn(ratingsApi, 'get').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  try {
    await act(async () => root.render(createElement(CommunityRating, target)));
    expect(el.textContent).toContain('4.5 / 5');
    expect(el.querySelector('input')).toBeNull();
    await act(async () => finish({ counts: [0, 0, 0, 1, 2], mine: 4 }));
    expect(el.textContent).toContain('4.7 / 5');
    expect(el.textContent).toContain('You · 4/5');
    expect(CacheManager.get(appScoresKey)).toEqual([{ id: target.id, average: 4.5, count: 2, counts: [0, 0, 0, 1, 1] }]);
  } finally { CacheManager.remove(appScoresKey); }
});

it('restores the previous score on undo and after a failed save', async () => {
  const saved = vi.spyOn(ratingsApi, 'set')
    .mockResolvedValueOnce({ counts: [0, 0, 0, 0, 1], mine: 5 })
    .mockResolvedValueOnce({ counts: [0, 1, 0, 0, 0], mine: 2 })
    .mockRejectedValueOnce(new Error('Offline'));
  await render([0, 1, 0, 0, 0], 2);
  await act(async () => el.querySelectorAll('input')[4].click());
  expect(el.querySelector('.cr-average')?.textContent).toContain('5.0 / 5');
  expect(el.querySelector('.cr-breakdown')?.textContent).toContain('Positive 1');
  await act(async () => el.querySelector('button')!.click());
  expect(saved).toHaveBeenLastCalledWith(target, 2);
  expect(el.querySelector('.cr-breakdown')?.textContent).toContain('Negative 1');
  await act(async () => el.querySelectorAll('input')[3].click());
  expect(el.querySelector('[role=status]')?.textContent).toContain('Try again');
  expect(el.querySelectorAll('input')[1].checked).toBe(true);
});

it('retains admin highlights and existing metadata for both types of listing', () => {
  const metadata = { highlights: ['Offline', 'Tracking'], existing_key: 'kept' };
  const input = contentPayload({ name: 'Reader', metadata }, ['group']);
  for (const prepare of [prepareAppPayload, prepareExtensionPayload]) {
    const result = prepare(input, true);
    expect(result.payload.metadata).toMatchObject(metadata);
    expect(result.groupIds).toEqual(['group']);
  }
});

it('keeps newer admin release data and never carries a GitHub version to another host', async () => {
  const github = vi.fn(async (url: string) => Response.json(url.endsWith('/latest') ? {
    tag_name: 'v2', published_at: '2026-10-20', assets: [],
  } : []));
  vi.stubGlobal('fetch', github);
  function Release({ repo, date }: { repo: string; date: string }) {
    const { release } = useGitHubRelease(repo, date, { version: 'admin', date });
    return createElement('span', null, release?.version);
  }
  const repo = 'https://github.com/example/reader';
  await act(async () => root.render(createElement(Release, { repo, date: '2026-10-25' })));
  expect(el.textContent).toBe('admin');
  await act(async () => root.render(createElement(Release, { repo, date: '2026-10-10' })));
  expect(el.textContent).toBe('v2');
  await act(async () => root.render(createElement(Release, {
    repo: 'https://codeberg.org/example/reader', date: '2026-10-10',
  })));
  expect(el.textContent).toBe('admin');
  expect(github).toHaveBeenCalledTimes(2);
});
