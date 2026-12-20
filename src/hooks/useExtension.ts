import { alternativeId } from '@/utils/listingAlternative';
import { useDataCache } from './useDataCache';
import { extensionSource, DETAIL_TTL, type ListingMetadata } from './listingSource';
import type { ExtensionData } from '../types/data';

export function useExtension(extensionId?: string, { preview = false } = {}): { extension: ExtensionData | null; loading: boolean } {
  function normalize(data: Awaited<ReturnType<typeof extensionSource.get>>): ExtensionData | null {
    if (!data) return null;

    const meta = data.metadata as ListingMetadata | null;
    return {
      id: data.id,
      replacementId: alternativeId(meta?.dev_status, data.id, meta?.replacement_id),
      highlights: meta?.highlights,
      author: data.author || undefined,
      platforms: data.platforms || [],
      seoTitle: data.seo_title,
      moderatorNote: data.moderator_note,
      noteSeverity: data.note_severity,
      noticeSticky: data.notice_sticky,
      slug: data.slug || undefined,
      name: data.name,
      info: data.short_description || data.description || '',
      shortDescription: data.short_description,
      logoUrl: data.icon_url,
      types: data.types || (data.tags ?? []).filter(tag => /^(manga|anime|light novel|multi)$/i.test(tag)),
      region: data.region || undefined,
      language: data.language || '',
      accentColor: data.accent_color || data.icon_color,
      autoUrl: data.auto_url || '',
      manualUrl: data.manual_url || '',
      supportedApps: (data.compatible_with || []).map((app: string) => app.toLowerCase()),
      lastUpdated: data.last_updated || '',
      verifiedUpdate: data.verified_update ?? undefined,
      overview: data.description || undefined,
      github: data.repo_url,
      gitProvider: meta?.git_provider || undefined,
      website: data.source_url || undefined,
      keywords: data.tags || [],
      tutorials: Array.isArray(data.tutorials) ? data.tutorials as unknown as ExtensionData['tutorials'] : [],
      installUrls: (() => {
        if (meta?.install_urls && Array.isArray(meta.install_urls) && meta.install_urls.length > 0) {
          return meta.install_urls;
        }
        const legacy: NonNullable<ExtensionData['installUrls']> = [];
        if (data.auto_url) legacy.push({ label: 'Auto Install', url: data.auto_url, type: 'auto' });
        if (data.manual_url) legacy.push({ label: 'Copy URL', url: data.manual_url, type: 'copy' });
        return legacy;
      })(),
      socialUrls: (Array.isArray(data.social_urls) && data.social_urls.length > 0)
        ? data.social_urls.filter((u): u is string => typeof u === 'string' && !!u)
        : (data.discord_url ? [data.discord_url] : []),
      rating: 0,
      downloadCount: data.download_count || 0,
      likes: data.likes_count || 0,
      devStatus: meta?.dev_status || undefined,
    };
  }

  const { data: extension, loading } = useDataCache<ExtensionData | null>(
    `extension_details_${extensionId}`,
    async () => normalize(extensionId ? await extensionSource.get(extensionId) : null),
    { ttl: DETAIL_TTL, refreshOnExpiry: true, enabled: !!extensionId },
  );

  // A preview never enters the detail cache or survives a failed check.
  if (loading && preview && extensionId) {
    const row = extensionSource.preview(extensionId);
    if (row) return { extension: normalize(row), loading: false };
  }
  return { extension, loading };
}
