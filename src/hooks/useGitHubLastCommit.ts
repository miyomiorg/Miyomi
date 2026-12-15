import { useDataCache } from './useDataCache';

export interface CommitData {
  date: string;
  author: string;
  message: string;
  url: string;
  sha: string;
}

// Only root repository links have an unambiguous default-branch date.
// The site footer also passes the short owner/repo form.
function repository(value?: string): string | undefined {
  if (!value) return;
  const match = /^(?:https?:\/\/(?:www\.)?github\.com\/)?([a-z0-9-]+)\/([a-z0-9_.-]+)\/?(?:[?#].*)?$/i.exec(value.trim());
  if (!match) return;
  const repo = match[2].replace(/\.git$/i, '');
  if (!repo || repo === '.' || repo === '..') return;
  return match[1] + '/' + repo;
}

async function fetchCommit(repo?: string): Promise<CommitData> {
  if (!repo) throw new Error('Missing repository');
  const response = await fetch('https://api.github.com/repos/' + repo + '/commits?per_page=1', {
    headers: { Accept: 'application/vnd.github+json' },
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('GitHub commit unavailable');
  const [head] = await response.json();
  // A rebased or merged change can have a much earlier author date.
  const date = head?.commit?.committer?.date;
  if (!/^[0-9a-f]{40}$/i.test(head?.sha) || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
    throw new Error('Invalid GitHub commit');
  }
  return {
    date,
    author: head.commit.author?.name ?? '',
    message: (head.commit.message ?? '').split('\n')[0],
    url: 'https://github.com/' + repo + '/commit/' + head.sha,
    sha: head.sha.slice(0, 7),
  };
}

export function useGitHubLastCommit(githubUrl?: string) {
  const repo = repository(githubUrl);
  const { data, loading } = useDataCache(
    'github_commit:' + repo,
    () => fetchCommit(repo),
    { enabled: !!repo, ttl: 10 * 60_000 },
  );
  return { commit: repo ? data : null, loading };
}
