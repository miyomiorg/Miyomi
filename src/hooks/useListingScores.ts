import { useMemo } from 'react';
import { appScoresKey, extensionScoresKey, ratingsApi, type RatingTarget } from '@/services/api/ratings';
import { useDataCache } from './useDataCache';

export type DirectoryOptions = { enabled?: boolean; includeRatings?: boolean };

export function useListingScores<T extends { id: string }>(
  type: RatingTarget['type'], listings: T[] | null, options: DirectoryOptions,
) {
  const apps = type === 'app';
  const { data: scores } = useDataCache(
    apps ? appScoresKey : extensionScoresKey,
    apps ? ratingsApi.appScores : ratingsApi.extensionScores,
    { enabled: options.enabled !== false && options.includeRatings !== false, ttl: 60_000 },
  );
  return useMemo(() => {
    if (!listings || !scores) return listings ?? [];
    // Missing rows mean unrated only after a successful summary request.
    const byId = new Map(scores.map(row => [row.id, row]));
    return listings.map(item => {
      const row = byId.get(item.id);
      return { ...item, rating: row?.average, ratingCount: row?.count ?? 0 };
    });
  }, [listings, scores]);
}
