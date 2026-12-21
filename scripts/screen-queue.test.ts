import { afterEach, expect, it, vi } from 'vitest';
import { discoverScreens, readmeImages } from '../worker/lib/screen-discovery';
import { websiteImages } from '../worker/lib/screen-queue';

afterEach(() => vi.unstubAllGlobals());

it('preserves only same-site HTTPS image paths without credentials, queries or fragments', () => {
  const site = 'https://reader.org';
  const home = 'https://miyomi.app';
  expect(websiteImages(site, [
    site + '/library.png?size=4#top', site + '/library.png', 'https://other.org/home.jpg',
    'https://user@reader.org/home.jpg', 'https://reader.org/readme.txt', 'http://reader.org/a.png',
  ], home)).toEqual([site + '/library.png']);
  expect(websiteImages(home, [home + '/private.png'], home)).toEqual([]);
  expect(websiteImages('https://127.0.0.1', ['https://127.0.0.1/home.png'], home)).toEqual([]);
});

it('takes bounded, same-repository screenshot references from Markdown and HTML', () => {
  const links = readmeImages('owner/app', [
    '![Library](docs/library.webp)',
    '<img src="https://github.com/owner/app/blob/main/settings.jpg">',
    '![Library duplicate](./docs/library.webp)',
    '![screenshot](https://external.example/preview.png)',
    '![screenshot](//external.example/preview.png)',
    '![screenshot](../../../owner/other/main/preview.png)',
    '![logo](screenshots/logo.png)',
    '![screenshot](docs/main.png?token=value)',
    '![screenshot](docs/main.svg)',
  ].join('\n'));
  expect(links).toEqual([
    'https://raw.githubusercontent.com/owner/app/HEAD/docs/library.webp',
    'https://raw.githubusercontent.com/owner/app/main/settings.jpg',
  ]);
  expect(readmeImages('owner/app', Array.from({length: 20}, (_, n) => '![screen](' + n + '.png)').join('\n'))).toHaveLength(6);
});

it('never scans arbitrary hosts or follows redirects and leaves transient errors for retry', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, {status: 302}));
  vi.stubGlobal('fetch', fetch);
  expect(await discoverScreens('https://other.example/repo/app')).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
  await expect(discoverScreens('owner/app')).rejects.toThrow();
  expect(fetch).toHaveBeenCalledExactlyOnceWith('https://raw.githubusercontent.com/owner/app/HEAD/README.md',
    expect.objectContaining({redirect:'manual'}));
});

it('falls back to Fastlane headers without downloading images or assuming extra files', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response('No screenshots'))
    .mockResolvedValueOnce(new Response(null, {headers: {'Content-Type':'image/png'}}))
    .mockResolvedValueOnce(new Response(null, {status: 404}));
  vi.stubGlobal('fetch', fetch);
  const links = await discoverScreens('owner/app');
  expect(links).toEqual(['https://raw.githubusercontent.com/owner/app/HEAD/fastlane/metadata/android/en-US/images/phoneScreenshots/1.png']);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[1][1]).toMatchObject({method:'HEAD',redirect:'manual'});
});
