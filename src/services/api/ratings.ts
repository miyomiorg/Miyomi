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

export const ratingsApi = {
  get: (target: RatingTarget) => http.get<Rating>(path(target)).then(validate),
  set: (target: RatingTarget, score: number) =>
    http.post<Rating>(path(target), { score }).then(validate),
};
