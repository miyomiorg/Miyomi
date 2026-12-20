import { useMemo } from 'react';
import { recentDownloads } from './useGitHubRelease';
import { useListingScores, type DirectoryOptions } from './useListingScores';
import { cachedList } from './useDataCache';
import { appSource } from './listingSource';
import type { AppData } from '../types/data';

export const appList = cachedList(
  'apps_list_meta',
  async (): Promise<AppData[]> => {
    const data = await appSource.list();

    return (data || []).map((app: any) => ({
      id: app.id,
      moderatorNote: app.moderator_note,
      noteSeverity: app.note_severity,
      noticeSticky: app.notice_sticky,
      slug: app.slug || undefined,
      name: (app.name || '').trim(),
      shortDescription: app.short_description || app.metadata?.shortDescription,
      description: app.description || '',
      contentTypes: app.content_types || [],
      platforms: app.platforms || [],
      accentColor: app.icon_color || app.accent_color,
      logoUrl: app.icon_url,
      author: app.author,
      keywords: Array.from(new Set([
        ...(Array.isArray(app.tags) ? app.tags : []),
        ...(Array.isArray(app.metadata?.keywords) ? app.metadata.keywords : []),
      ])),
      supportedExtensions: app.compatible_with || [],
      lastUpdated: app.last_release_date || app.updated_at || app.created_at,
      githubUrl: app.repo_url,
      githubRelease: app.github_release,
      releaseDate: app.last_release_date,
      officialSite: app.website_url,
      discordUrl: app.discord_url,
      socialUrls: (Array.isArray(app.social_urls) && app.social_urls.length > 0)
        ? app.social_urls.filter((u: string) => u)
        : (app.discord_url ? [app.discord_url] : []),
      tutorials: app.tutorials || [],
      forkOf: app.fork_of,
      upstreamUrl: app.upstream_url,
      status: app.status,
      devStatus: app.metadata?.dev_status || undefined,
      downloads: app.download_count || undefined,
      createdAt: app.created_at || undefined,
    }));
  },
  { ttl: 5 * 60_000 },
);

export function useAppMeta(options: DirectoryOptions = {}): { apps: AppData[]; loading: boolean } {
  const { data: apps, loading } = appList.useList(options.enabled);

  const current = useMemo(() => apps?.map(app => {
    const downloads = recentDownloads(app.githubUrl, app.githubRelease, app.releaseDate);
    return downloads ? { ...app, downloads } : app;
  }) ?? null, [apps]);
  const listings = useListingScores('app', current, options);
  return { apps: listings, loading };
}