import { alternativeId } from '@/utils/listingAlternative';
import { readScreens } from '@/utils/appScreenshots';
import { useDataCache } from './useDataCache';
import { appSource, DETAIL_TTL, type ListingMetadata } from './listingSource';
import type { AppData } from '../types/data';

export function useApp(appId?: string, { preview = false } = {}): { app: AppData | null; loading: boolean } {
  function normalize(data: Awaited<ReturnType<typeof appSource.get>>): AppData | null {
    if (!data) return null;
    const meta = data.metadata as ListingMetadata | null;

    return {
      id: data.id,
      replacementId: alternativeId(meta?.dev_status, data.id, meta?.replacement_id),
      highlights: meta?.highlights,
      screenshots: readScreens(meta?.screenshots),
      seoTitle: data.seo_title,
      moderatorNote: data.moderator_note,
      noteSeverity: data.note_severity,
      noticeSticky: data.notice_sticky,
      slug: data.slug || undefined,
      name: (data.name || '').trim(),
      description: data.description || '',
      version: data.version || undefined,
      contentTypes: data.content_types || (data.tags ?? []).filter(tag => /^(manga|anime|light novel|multi)$/i.test(tag)),
      platforms: (data.platforms || []) as AppData['platforms'],
      accentColor: data.icon_color || data.accent_color,
      logoUrl: data.icon_url,
      author: data.author,
      keywords: data.tags || [],
      supportedExtensions: data.compatible_with || [],
      lastUpdated: data.last_release_date || undefined,
      githubUrl: data.repo_url,
      githubRelease: data.github_release,
      getApp: data.download_url || undefined,
      officialSite: data.website_url,
      discordUrl: data.discord_url,
      socialUrls: (Array.isArray(data.social_urls) && data.social_urls.length > 0)
        ? data.social_urls.filter((u): u is string => typeof u === 'string' && !!u)
        : (data.discord_url ? [data.discord_url] : []),
      tutorials: Array.isArray(data.tutorials) ? data.tutorials as unknown as AppData['tutorials'] : [],
      forkOf: data.fork_of,
      upstreamUrl: data.upstream_url,
      status: data.status,
      downloads: data.download_count || undefined,
      likes: data.likes_count || undefined,
      shortDescription: data.short_description || meta?.shortDescription || undefined,
      rating: meta?.rating || undefined,
      devStatus: meta?.dev_status || undefined,
      gitProvider: meta?.git_provider || undefined,
    };
  }

  const { data: app, loading } = useDataCache<AppData | null>(
    `app_details_${appId}`,
    async () => normalize(appId ? await appSource.get(appId) : null),
    { ttl: DETAIL_TTL, refreshOnExpiry: true, enabled: !!appId },
  );

  // A preview never enters the detail cache or survives a failed check.
  if (loading && preview && appId) {
    const row = appSource.preview(appId);
    if (row) return { app: normalize(row), loading: false };
  }
  return { app, loading };
}
