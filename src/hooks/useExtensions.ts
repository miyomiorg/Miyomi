import { useListingScores, type DirectoryOptions } from './useListingScores';
import { cachedList } from './useDataCache';
import { extensionSource } from './listingSource';
import type { ExtensionData } from '../types/data';

export const extensionList = cachedList(
  'extensions_list_v3',
  async (): Promise<ExtensionData[]> => {
    const data = await extensionSource.list();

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
  },
  { ttl: 10 * 60_000 },
);

export function useExtensions(options: DirectoryOptions = {}): { extensions: ExtensionData[]; loading: boolean } {
  const { data: extensions, loading } = extensionList.useList(options.enabled);

  const listings = useListingScores('extension', extensions, options);
  return { extensions: listings, loading };
}
