// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { HomePage } from '../src/pages/HomePage';

it('keeps homepage navigation available without loading the catalog or opening search on focus', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const openSearch = vi.fn();
  window.addEventListener('open-search-modal', openSearch);

  try {
    await act(async () => {
      root.render(createElement(MemoryRouter, null, createElement(HomePage)));
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(Array.from(host.querySelectorAll('a'), a => a.getAttribute('href'))).toEqual([
      '/software', '/extensions', '/guides', '/blog',
      'https://discord.gg/hfYtH9hrRm', 'https://x.com/iiTachiyomi', 'https://t.me/iitachiyomi', 'https://www.youtube.com/@iitachiyomi',
    ]);
    expect(host.querySelector('a[href^="https://x.com/"]')?.textContent).toBe('X');

    const search = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    search.focus();
    expect(openSearch).not.toHaveBeenCalled();
    search.click();
    expect(openSearch).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener('open-search-modal', openSearch);
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
