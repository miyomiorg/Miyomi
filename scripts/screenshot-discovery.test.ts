// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { findScreens } from '../src/services/api/screenshotDiscovery';

afterEach(() => vi.unstubAllGlobals());

it('limits discovery to official images, deduplicates and omits credentials', async () => {
  const raw = 'https://raw.githubusercontent.com/reader/app/main/1.png';
  const fetch = vi.fn(async (url: string) => url.startsWith('https://api.github.com/')
    ? Response.json([raw, raw, raw.replace('/app/', '/other/')].map(download_url => ({ type: 'file', size: 1500, download_url })))
    : new Response('<img src="/logo.png"><img src="/reader.webp"><img src="//other.org/screenshots.png">', {
      headers: { 'Content-Type': 'text/html' },
    }));
  vi.stubGlobal('fetch', fetch);
  const result = await findScreens('https://github.com/reader/app', 'https://reader.org', new AbortController().signal);
  expect(result).toEqual([{ source: 'GitHub', url: raw }, { source: 'Website', url: 'https://reader.org/reader.webp' }]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledWith('https://reader.org/', expect.objectContaining({
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
  }));
});

it('leaves manual upload available when the sources are inaccessible', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('CORS'));
  vi.stubGlobal('fetch', fetch);
  expect(await findScreens('', 'https://reader.org', new AbortController().signal)).toEqual([]);
  expect(await findScreens('invalid', 'http://localhost', new AbortController().signal)).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
});
