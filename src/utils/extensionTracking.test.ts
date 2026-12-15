import { describe, expect, it } from 'vitest';
import { catalogueFile, updateSource } from './extensionTracking';

const repo = 'https://github.com/demo/project';
const root = 'https://raw.githubusercontent.com/demo/feeds/';
const file = root + 'repo/index.min.json';
const catalogue = { kind: 'catalogue', repo: 'demo/feeds', branch: 'repo', path: 'index.min.json' };

describe('extension update sources', () => {
  it.each([
    file,
    'aniyomi://extension-store?url=' + encodeURIComponent(file),
    'https://cdn.jsdelivr.net/gh/demo/feeds@repo/index.min.json',
    root + 'refs/heads/repo/index.min.json?cache=1',
    'https://github.com/demo/feeds/raw/repo/index.min.json',
  ])('prefers the install catalogue over the linked source project for %s', link => {
    expect(updateSource({ repo, installs: [link] })).toEqual(catalogue);
  });

  it('keeps protobuf and explicit GitHub Pages locations distinct', () => {
    expect(updateSource({ repo, installs: [root + 'repo/index.pb'] })).toEqual({ ...catalogue, path: 'index.pb' });
    const pages = 'https://demo.github.io/feeds/index.min.json';
    expect(updateSource({ repo, installs: [pages] })).toBeUndefined();
    expect(updateSource({ repo, installs: [pages, 'https://aidoku.app/add-source-list/?url=' + root + 'gh-pages/'] }))
      .toEqual({ ...catalogue, branch: 'gh-pages' });
  });

  it('respects editor choices and never infers an update from a source commit', () => {
    const entry = { repo, installs: [file] };
    expect(updateSource({ repo, installs: [] })).toEqual({ kind: 'release', repo: 'demo/project' });
    expect(updateSource({ ...entry, mode: 'release' })).toEqual({ kind: 'release', repo: 'demo/project' });
    expect(updateSource({ ...entry, mode: 'activity' })).toEqual({ kind: 'activity', repo: 'demo/project' });
    expect(updateSource({ ...entry, mode: 'catalogue', catalogue: root + 'main/nested/index.json' }))
      .toEqual({ ...catalogue, branch: 'main', path: 'nested/index.json' });
    expect(updateSource({ ...entry, mode: 'manual' })).toBeUndefined();
    expect(updateSource({ repo: 'https://gitlab.com/demo/project', installs: [] })).toBeUndefined();
    expect(updateSource({ repo, installs: ['https://other.example/index.json'] })).toBeUndefined();
  });

  it.each(['', null, 'https://example.org/d/r/main/file.json', root + 'main/../file.json',
    root + 'repo/index.html', root + 'repo//file.json', 'https://raw.githubusercontent.com.example.org/a/b/c/file.pb',
  ])('skips an unsupported catalogue URL %s', link => {
    expect(catalogueFile(link)).toBeUndefined();
  });
});
