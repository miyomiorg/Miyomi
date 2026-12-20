import { CacheManager } from '@/utils/cache';
import { http } from './http';

export type RatingTarget = { type: 'app' | 'extension'; id: string };
export type Rating = { counts: number[]; mine: number };

function path({ type, id }: RatingTarget) {
  return `/ratings/${type}/${encodeURIComponent(id)}`;
}

function validate(data: Rating): Rating {
  if (!Array.isArray(data?.counts) || data.counts.length !== 5 ||
      !data.counts.every(n => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isInteger(data.mine) || data.mine < 0 || data.mine > 5) {
    throw new Error('Invalid rating response');
  }
  return data;
}

export const extensionScoresKey = 'extension_rating_summaries';
export const appScoresKey = 'app_rating_summaries';
type ListingScore = { id: string; average: number; count: number; counts?: number[] };

// Only anonymous totals may be reused. Always request the visitor's own vote.
export function cachedCounts({ type, id }: RatingTarget) {
  const key = type === 'extension' ? extensionScoresKey : appScoresKey;
  const rows = CacheManager.get<ListingScore[]>(key, 60_000);
  if (!Array.isArray(rows)) return;
  const row = rows.find(r => r?.id === id);
  if (!row) return [0, 0, 0, 0, 0];
  const counts = row.counts;
  if (Array.isArray(counts) && counts.length === 5 &&
      counts.every(n => Number.isSafeInteger(n) && n >= 0) &&
      counts.reduce((sum, n) => sum + n, 0) === row.count) return counts;
}

async function scores(type: RatingTarget['type']) {
  const rows = await http.get<ListingScore[]>('/ratings/' + type + 's');
  if (!Array.isArray(rows) || rows.some(row => typeof row?.id !== 'string' ||
    !Number.isFinite(row.average) || row.average < 1 || row.average > 5 ||
    !Number.isSafeInteger(row.count) || row.count < 1)) {
    throw new Error('Invalid ' + type + ' ratings');
  }
  return rows;
}

export const ratingsApi = {
  appScores: () => scores('app'),
  extensionScores: () => scores('extension'),
  get: (target: RatingTarget) => http.get<Rating>(path(target)).then(validate),
  set: async (target: RatingTarget, score: number) => {
    const result = validate(await http.post<Rating>(path(target), { score }));
    CacheManager.remove(target.type === 'extension' ? extensionScoresKey : appScoresKey);
    return result;
  },
};
