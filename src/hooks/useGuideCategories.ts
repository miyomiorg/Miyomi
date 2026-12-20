import { cachedList } from './useDataCache';
import { dataService } from '@/services/dataService';

export const guideList = cachedList('guide_categories_v1', () => dataService.getGuideCategories(), { ttl: 300_000 });

export function useGuideCategories(options: { enabled?: boolean } = {}) {
  const { data, loading, error, refetch } = guideList.useList(options.enabled);

  return { categories: data || [], loading, error, refetch };
}
