// Shared by the editor and the Worker. Only parsed GitHub coordinates ever
// reach the scheduler. A pasted install URL is never fetched directly.
export type UpdateMode = 'auto' | 'catalogue' | 'release' | 'activity' | 'manual';
export type UpdateSource =
  | { kind: 'catalogue'; repo: string; branch: string; path: string }
  | { kind: 'release' | 'activity'; repo: string };

export type ExtensionUpdate = {
  kind: UpdateSource['kind'];
  date: string;
  checked: number;
  url: string;
};

export function updateMode(value: unknown): UpdateMode {
  return value === 'catalogue' || value === 'release' || value === 'activity' || value === 'manual'
    ? value : 'auto';
}

export function project(value: unknown) {
  if (typeof value !== 'string') return;
  const match = /^(?:https:\/\/(?:www\.)?github\.com\/)?([a-z0-9-]{1,39}\/[a-z0-9_.-]{1,104})\/?(?:[?#].*)?$/i.exec(value.trim());
  const repo = match?.[1].replace(/\.git$/i, '');
  if (repo && !/\/\.{0,2}$/.test(repo)) return repo;
}

export function catalogueFile(raw: unknown): UpdateSource | undefined {
  if (typeof raw !== 'string' || raw.length > 2048) return;
  const file = raw.trim().replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:raw|blob)\//i,
    'https://raw.githubusercontent.com/$1/').replace(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+\/[^/@]+)@/i,
    'https://raw.githubusercontent.com/$1/');
  const parts = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(?:refs\/heads\/)?([\w.-]{1,100})\/([\w./-]{1,320}\.(?:json|pb))(?:[?#].*)?$/i.exec(file);
  if (!parts) return;
  const repo = project(parts[1]);
  const [, , branch, path] = parts;
  if (!repo || [branch, ...path.split('/')].some(segment => !segment || segment === '.' || segment === '..')) return;
  return { kind: 'catalogue', repo, branch, path };
}

function installTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const link = new URL(value);
    return link.searchParams.get('url') || value;
  } catch {
    return '';
  }
}

export function updateSource(input: {
  mode?: unknown; catalogue?: unknown; repo?: unknown; installs: unknown[];
}): UpdateSource | undefined {
  const mode = updateMode(input.mode);
  if (mode === 'manual') return;
  if (mode === 'catalogue') return catalogueFile(input.catalogue);
  if (mode === 'auto') {
    const links = input.installs.map(installTarget).filter(Boolean);
    for (const link of links) {
      const file = catalogueFile(link);
      if (file) return file;
    }
    // A GitHub Pages URL alone does not prove which branch publishes it.
    // Some install buttons also specify the raw branch root (e.g. Aidoku).
    for (const link of links) {
      const pages = /^https:\/\/([\w-]+)\.github\.io\/([\w.-]+)\/([\w./-]+\.(?:json|pb))$/i.exec(link);
      if (!pages) continue;
      const prefix = 'https://raw.githubusercontent.com/' + pages[1] + '/' + pages[2] + '/';
      const root = links.find(x => x.toLowerCase().startsWith(prefix.toLowerCase()) && /^[\w.-]+\/$/.test(x.slice(prefix.length)));
      if (root) return catalogueFile(root + pages[3]);
    }
    // A catalogue on another host may have no connection to project releases.
    if (links.some(link => /\.(?:json|pb)(?:[?#]|$)/i.test(link))) return;
  }
  const repo = project(input.repo);
  if (repo) return { kind: mode === 'activity' ? 'activity' : 'release', repo };
}
