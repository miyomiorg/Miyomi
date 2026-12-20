import { useState, useEffect } from 'react';
import type { ReleaseSummary } from '../types/data';

interface GitHubRelease {
  tag_name: string;
  name: string;
  published_at: string;
  html_url: string;
  body: string;
  prerelease: boolean;
  draft: boolean;
  assets: Array<{
    name: string;
    browser_download_url: string;
    size: number;
    download_count: number;
  }>;
}

export interface ReleaseData {
  version: string;
  date: string;
  name: string;
  url: string;
  notes: string;
  downloads: number;
  assets: GitHubRelease['assets'];
  isPrerelease: boolean;
}

interface UseGitHubReleaseReturn {
  release: ReleaseData | null;
  loading: boolean;
  error: string | null;
}

const CACHE_DURATION = 1000 * 60 * 10; // 10 minutes
const releaseCache: Map<string, { data: ReleaseData; timestamp: number }> = new Map();

/**
 * Extracts owner/repo from a GitHub URL
 * @param url - GitHub URL (e.g., "https://github.com/owner/repo")
 * @returns "owner/repo" string or null if invalid
 */
function extractRepoFromUrl(url: string): string | null {
  try {
    if (!url.startsWith('http')) {
      const parts = url.split('/');
      if (parts.length === 2 && parts[0] && parts[1]) {
        return url;
      }
      return null;
    }

    const urlObj = new URL(url);
    if (!['github.com', 'www.github.com'].includes(urlObj.hostname)) return null;
    const pathParts = urlObj.pathname.split('/').filter(Boolean);

    if (pathParts.length >= 2) {
      return `${pathParts[0]}/${pathParts[1]}`;
    }

    return null;
  } catch (error) {
    console.error('Failed to parse GitHub URL:', error);
    return null;
  }
}


export function recentDownloads(url?: string, shared?: ReleaseSummary, adminDate?: string) {
  const repo = url && extractRepoFromUrl(url);
  const local = repo ? releaseCache.get(repo) : undefined;
  const release = local && Date.now() - local.timestamp < CACHE_DURATION && local.timestamp > (shared?.checked ?? 0)
    ? local.data : shared;
  if (release && !(Date.parse(adminDate ?? '') > Date.parse(release.date))) return release.downloads;
}

const normalizeInitialData = (data: Partial<ReleaseData>, fallbackDate?: string): ReleaseData => ({
  version: data.version || 'N/A',
  date: data.date || fallbackDate || '',
  name: data.name || 'Latest Version',
  url: data.url || '',
  notes: data.notes || '',
  downloads: data.downloads || 0,
  assets: data.assets || [],
  isPrerelease: data.isPrerelease || false,
});

export function useGitHubRelease(
  githubUrl?: string,
  fallbackDate?: string,
  initialData?: Partial<ReleaseData>,
  shared?: ReleaseSummary,
): UseGitHubReleaseReturn {
  const githubRepo = githubUrl ? extractRepoFromUrl(githubUrl) : null;
  const [remote, setRemote] = useState<{
    repo: string;
    data: ReleaseData | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!githubRepo || shared) return;
    const controller = new AbortController();
    const { signal } = controller;
    const fetchRelease = async () => {
      try {
        const headers = {
          Accept: 'application/vnd.github.v3+json',
        };

        const sumDownloads = (releases: GitHubRelease[]) =>
          releases
            .filter(release => !release.draft)
            .reduce(
              (total, release) =>
                total +
                release.assets.reduce(
                  (assetSum, asset) => assetSum + asset.download_count,
                  0
                ),
              0
            );

        const fetchLifetimeDownloads = async (
          initialReleases?: GitHubRelease[]
        ): Promise<number> => {
          let total = 0;
          let nextPage = 1;

          if (initialReleases) {
            total += sumDownloads(initialReleases);
            if (initialReleases.length < 100) {
              return total;
            }
            nextPage = 2;
          }

          while (true) {
            const response = await fetch(
              `https://api.github.com/repos/${githubRepo}/releases?per_page=100&page=${nextPage}`,
              { headers, signal }
            );

            if (!response.ok) {
              throw new Error(`GitHub API error: ${response.status}`);
            }

            const releases: GitHubRelease[] = await response.json();

            if (releases.length === 0) {
              break;
            }

            total += sumDownloads(releases);

            if (releases.length < 100) {
              break;
            }

            nextPage += 1;
          }

          return total;
        };

        const cached = releaseCache.get(githubRepo);
        if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
          setRemote({ repo: githubRepo, data: cached.data, error: null });
          return;
        }

        const processReleaseData = (data: GitHubRelease): ReleaseData => {
          const totalDownloads = data.assets.reduce(
            (sum, asset) => sum + asset.download_count,
            0
          );

          return {
            version: data.tag_name,
            date: data.published_at,
            name: data.name || data.tag_name,
            url: data.html_url,
            notes: data.body || '',
            downloads: totalDownloads,
            assets: data.assets,
            isPrerelease: data.prerelease,
          };
        };

        let response = await fetch(
          `https://api.github.com/repos/${githubRepo}/releases/latest`,
          { headers, signal }
        );

        let releaseData: ReleaseData;
        let initialReleasePage: GitHubRelease[] | undefined;

        if (response.ok) {
          const data: GitHubRelease = await response.json();
          releaseData = processReleaseData(data);
        } else if (response.status === 404) {
          // No latest release found (only pre-releases), fetch all releases instead
          response = await fetch(
            `https://api.github.com/repos/${githubRepo}/releases?per_page=100`,
            { headers, signal }
          );

          if (!response.ok) {
            throw new Error(`GitHub API error: ${response.status}`);
          }

          const releases: GitHubRelease[] = await response.json();
          initialReleasePage = releases;

          if (releases.length === 0) {
            throw new Error('No releases found');
          }

          const nonDraftReleases = releases.filter(release => !release.draft);

          if (nonDraftReleases.length === 0) {
            throw new Error('No published releases found');
          }

          releaseData = processReleaseData(nonDraftReleases[0]);
        } else {
          throw new Error(`GitHub API error: ${response.status}`);
        }

        // Don't wait for paginated lifetime totals to display the verified tag.
        // A single release's count is not the application's lifetime count.
        if (signal.aborted) return;
        setRemote({ repo: githubRepo, data: { ...releaseData, downloads: 0 }, error: null });
        try {
          const lifetimeDownloads = await fetchLifetimeDownloads(initialReleasePage);
          releaseData = {
            ...releaseData,
            downloads: lifetimeDownloads || releaseData.downloads,
          };
        } catch (downloadError) {
          if (signal.aborted) return;
          releaseData = { ...releaseData, downloads: 0 };
          console.warn('Failed to fetch lifetime downloads:', downloadError);
        }

        if (signal.aborted) return;
        releaseCache.set(githubRepo, { data: releaseData, timestamp: Date.now() });
        setRemote({ repo: githubRepo, data: releaseData, error: null });
      } catch (err) {
        if (signal.aborted) return;
        setRemote({
          repo: githubRepo,
          data: null,
          error: err instanceof Error ? err.message : 'Failed to fetch release data',
        });
      }
    };

    void fetchRelease();
    return () => controller.abort();
  }, [githubRepo, shared?.checked]);

  // Never show another listing's release or regress to an older upstream version.
  const snapshot = initialData || fallbackDate
    ? normalizeInitialData(initialData ?? {}, fallbackDate) : null;
  const result = remote?.repo === githubRepo ? remote : null;
  const cached = githubRepo ? releaseCache.get(githubRepo) : undefined;
  const recent = cached && Date.now() - cached.timestamp < CACHE_DURATION ? cached : null;
  const live = shared && (!recent || shared.checked >= recent.timestamp)
    ? normalizeInitialData(shared) : result?.data ?? recent?.data;
  const preferSnapshot = snapshot?.version && snapshot.version !== 'N/A' && live
    && Date.parse(snapshot.date) > Date.parse(live.date);
  return {
    release: preferSnapshot ? snapshot : live ?? snapshot,
    loading: !!githubRepo && !result && !live,
    error: result?.error ?? null,
  };
}
