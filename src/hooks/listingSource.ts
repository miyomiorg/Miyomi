import { CacheManager } from '../utils/cache';
import { appsApi, extensionsApi } from '@/services/api';
import { ApiError } from '@/services/api/http';
import type { ExtensionData } from '../types/data';

export interface ListingMetadata {
  screenshots?: unknown;
  dev_status?: string;
  replacement_id?: string;
  highlights?: string[];
  git_provider?: string;
  install_urls?: ExtensionData['installUrls'];
  shortDescription?: string;
  rating?: number;
}

export const DETAIL_TTL = 60_000;

type PublicRow = { id: string; slug: string | null; status: string };

// Both directory endpoints already return sanitized, approved detail rows.
// Keep the last response briefly in this tab only. The longer-lived card
// cache is intentionally never a source for download links or notices.
function listingSource<Row extends PublicRow, Detail extends Row>(api: {
  list: () => Promise<Row[]>;
  get: (ref: string) => Promise<Detail>;
}) {
  let recent: Row[] = [];
  let expires = 0;
  let revision = -1;
  let cleanup: ReturnType<typeof setTimeout>;

  function matches(row: Row, ref: string) {
    return row.slug === ref || row.id === ref;
  }

  return {
    async list() {
      const started = Date.now();
      const version = CacheManager.revision;
      const rows = await api.list();
      if (version === CacheManager.revision) {
        recent = rows ?? [];
        revision = version;
        expires = started + DETAIL_TTL;
        clearTimeout(cleanup);
        cleanup = setTimeout(() => { recent = []; }, DETAIL_TTL);
      }
      return rows;
    },
    preview(ref: string) {
      if (revision !== CacheManager.revision || Date.now() >= expires) return;
      return recent.find(row => row.status === 'approved' && matches(row, ref));
    },
    async get(ref: string) {
      try {
        return await api.get(ref);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        // A confirmed removal wins over an earlier directory response.
        recent = recent.filter(row => !matches(row, ref));
        return null;
      }
    },
  };
}

export const appSource = listingSource(appsApi);
export const extensionSource = listingSource(extensionsApi);
