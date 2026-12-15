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
type ExtensionScore = { id: string; average: number; count: number };

export const ratingsApi = {
  extensionScores: async () => {
    const rows = await http.get<ExtensionScore[]>('/ratings/extensions');
    if (!Array.isArray(rows) || rows.some(row => typeof row?.id !== 'string' ||
      !Number.isFinite(row.average) || row.average < 1 || row.average > 5 ||
      !Number.isSafeInteger(row.count) || row.count < 1)) {
      throw new Error('Invalid extension ratings');
    }
    return rows;
  },
  get: (target: RatingTarget) => http.get<Rating>(path(target)).then(validate),
  set: async (target: RatingTarget, score: number) => {
    const result = validate(await http.post<Rating>(path(target), { score }));
    if (target.type === 'extension') CacheManager.remove(extensionScoresKey);
    return result;
  },
};
