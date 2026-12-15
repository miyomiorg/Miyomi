// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CacheManager } from '@/utils/cache';
import { appScoresKey, extensionScoresKey, ratingsApi } from './ratings';

function respond(data: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, data }))));
}

afterEach(() => {
  vi.unstubAllGlobals();
  CacheManager.remove(appScoresKey);
  CacheManager.remove(extensionScoresKey);
});

describe('directory ratings', () => {
  it('gets all app summaries in one request and rejects invalid scores', async () => {
    const scores = [{ id: 'one', average: 3.75, count: 4 }];
    respond(scores);
    expect(await ratingsApi.appScores()).toEqual(scores);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/ratings/apps', expect.anything());
    respond([{ id: 'one', average: 12, count: 1 }]);
    await expect(ratingsApi.appScores()).rejects.toThrow('Invalid app ratings');
  });

  it.each([4, 0])('invalidates only the app directory after saving %i', async score => {
    CacheManager.set(appScoresKey, []);
    CacheManager.set(extensionScoresKey, []);
    respond({ counts: [0, 0, 0, score ? 1 : 0, 0], mine: score });
    await ratingsApi.set({ type: 'app', id: 'one' }, score);
    expect(CacheManager.get(appScoresKey)).toBeNull();
    expect(CacheManager.get(extensionScoresKey)).toEqual([]);
  });

  it('reads all scores with one request and preserves fractional averages', async () => {
    const scores = [{ id: 'one', average: 4.5, count: 2 }, { id: 'two', average: 3, count: 1 }];
    respond(scores);
    expect(await ratingsApi.extensionScores()).toEqual(scores);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/ratings/extensions', expect.anything());
  });

  it('rejects invalid aggregates instead of displaying them as ratings', async () => {
    respond([{ id: 'old', average: 91, count: 1 }]);
    await expect(ratingsApi.extensionScores()).rejects.toThrow('Invalid extension ratings');
    respond([{ id: 'old', average: 4, count: -1 }]);
    await expect(ratingsApi.extensionScores()).rejects.toThrow('Invalid extension ratings');
  });

  it.each([5, 0])('refreshes the directory after saving score %i', async score => {
    CacheManager.set(extensionScoresKey, []);
    respond({ counts: [0, 0, 0, 0, score ? 1 : 0], mine: score });
    await ratingsApi.set({ type: 'extension', id: 'one' }, score);
    expect(CacheManager.get(extensionScoresKey)).toBeNull();
  });

  it('preserves scores on a failed save and unrelated app changes', async () => {
    CacheManager.set(extensionScoresKey, []);
    respond(null);
    await expect(ratingsApi.set({ type: 'extension', id: 'one' }, 5)).rejects.toThrow();
    respond({ counts: [0, 0, 0, 0, 1], mine: 5 });
    await ratingsApi.set({ type: 'app', id: 'one' }, 5);
    expect(CacheManager.get(extensionScoresKey)).toEqual([]);
  });
});
