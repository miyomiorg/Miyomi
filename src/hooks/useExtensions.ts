import { useMemo } from 'react';
import { extensionScoresKey, ratingsApi } from '@/services/api/ratings';
import { useDataCache } from './useDataCache';
import { extensionsApi } from '@/services/api';
import type { ExtensionData } from '../types/data';

export function useExtensions(options: { enabled?: boolean; includeRatings?: boolean } = {}): { extensions: ExtensionData[]; loading: boolean } {
  const fetchExtensions = async (): Promise<ExtensionData[]> => {
    const data = await extensionsApi.list();

    return (data || []).map((ext: any) => ({
      id: ext.id,
      moderatorNote: ext.moderator_note,
      noteSeverity: ext.note_severity,
      noticeSticky: ext.notice_sticky,
      slug: ext.slug,
      name: (ext.name || '').trim(),
      info: ext.short_description || ext.description || '',
      shortDescription: ext.short_description,
      logoUrl: ext.icon_url,
      types: ext.types || ext.tags || [],
      region: ext.region || 'Global',
      language: ext.language || '',
      accentColor: ext.icon_color || ext.accent_color,
      autoUrl: ext.auto_url,
      manualUrl: ext.manual_url,
      installUrls: (() => {
        const meta = ext.metadata as any;
        if (meta?.install_urls && Array.isArray(meta.install_urls) && meta.install_urls.length > 0) {
          return meta.install_urls;
        }
        const legacy: any[] = [];
        if (ext.auto_url) legacy.push({ label: 'Auto Install', url: ext.auto_url, type: 'auto' });
        if (ext.manual_url) legacy.push({ label: 'Copy URL', url: ext.manual_url, type: 'copy' });
        return legacy;
      })(),
      supportedApps: (ext.compatible_with || []).map((app: string) => app.toLowerCase()),
      lastUpdated: ext.last_updated || undefined,
      listingEditedAt: ext.updated_at,
      overview: ext.description || undefined,
      github: ext.repo_url,
      website: ext.source_url || undefined,
      keywords: Array.from(new Set([
        ...(Array.isArray(ext.tags) ? ext.tags : []),
        ...(Array.isArray(ext.metadata?.keywords) ? ext.metadata.keywords : []),
      ])),
      tutorials: Array.isArray(ext.tutorials) ? ext.tutorials : [],
      socialUrls: (Array.isArray(ext.social_urls) && ext.social_urls.length > 0)
        ? ext.social_urls.filter((u: string) => u)
        : (ext.discord_url ? [ext.discord_url] : []),
      downloadCount: ext.download_count || 0,
      likes: ext.likes_count || 0,
      createdAt: ext.created_at || undefined,
      devStatus: (ext.metadata as any)?.dev_status || undefined
    }));
  };

  const { data: extensions, loading } = useDataCache<ExtensionData[]>(
    'extensions_list_v3',
    fetchExtensions,
    { ttl: 1000 * 60 * 10, enabled: options.enabled } // 10 minutes fresh
  );

  const { data: scores } = useDataCache(extensionScoresKey, ratingsApi.extensionScores, {
    enabled: options.enabled !== false && options.includeRatings !== false,
    ttl: 60_000,
  });
  const listings = useMemo(() => {
    if (!extensions || !scores) return extensions ?? [];
    // No summary row means unrated only after the summary request succeeds.
    const byId = new Map(scores.map(row => [row.id, row]));
    return extensions.map(ext => {
      const row = byId.get(ext.id);
      return { ...ext, rating: row?.average, ratingCount: row?.count ?? 0 };
    });
  }, [extensions, scores]);

  return { extensions: listings, loading };
}
