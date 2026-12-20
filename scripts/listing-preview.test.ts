// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appSource, extensionSource, DETAIL_TTL } from '../src/hooks/listingSource';
import { useApp } from '../src/hooks/useApp';
import { useExtension } from '../src/hooks/useExtension';
import { CacheManager } from '../src/utils/cache';

const row = {
  id: '123', slug: 'reader', name: 'Reader', status: 'approved',
  moderatorNote: 'Check compatibility', downloadUrl: 'https://example.org/app',
  manualUrl: 'https://example.org/repo',
  metadata: { dev_status: 'suspended', replacement_id: 'other',
    screenshots: [{ id: '002242ec-32cb-4d0e-9fa0-b7af1e4e04ff', alt: 'Library' }] },
};
const ok = (data: unknown) => Response.json({ success: true, data });
let container: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  CacheManager.invalidate();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function App() {
  const { app, loading } = useApp('reader', { preview: true });
  return createElement('span', null, loading ? 'loading' : app
    ? [app.name, app.moderatorNote, app.replacementId, app.getApp, app.screenshots?.[0]?.alt].join('|') : 'missing');
}

function Extension() {
  const { extension: ext, loading } = useExtension('reader', { preview: true });
  return createElement('span', null, loading ? 'loading' : ext
    ? [ext.name, ext.moderatorNote, ext.replacementId, ext.installUrls?.[0]?.url, ext.verifiedUpdate?.date].join('|') : 'missing');
}

for (const [kind, source, Page, url] of [
  ['app', appSource, App, row.downloadUrl],
  ['extension', extensionSource, Extension, row.manualUrl],
] as const) {
  it(kind + ' renders fresh directory data while checking the detail exactly once', async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn().mockResolvedValueOnce(ok([row]))
      .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetch);
    await source.list();
    await act(async () => root.render(createElement(Page)));
    expect(container.textContent).toContain('Reader|Check compatibility|other|' + url);
    if (kind === 'app') expect(container.textContent).toContain('|Library');
    expect(CacheManager.get(kind + '_details_reader')).toBeNull();
    await act(async () => finish(ok({ ...row, name: 'Current', verifiedUpdate: { date: '2026-10-02' } })));
    expect(container.textContent).toContain('Current|');
    if (kind === 'app') expect(container.textContent).toContain('|Library');
    if (kind === 'extension') expect(container.textContent).toContain('2026-10-02');
    await act(async () => root.render(createElement(Page, { key: 'reopen' })));
    expect(container.textContent).toContain('Current|');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it(kind + ' excludes unapproved, expired and invalidated rows', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async () => ok([row, { ...row, id: '456', slug: 'other', status: 'pending' }])));
    await source.list();
    expect(source.preview('123')?.name).toBe('Reader');
    expect(source.preview('other')).toBeUndefined();
    vi.advanceTimersByTime(DETAIL_TTL);
    expect(source.preview('reader')).toBeUndefined();
    await source.list();
    CacheManager.invalidate();
    expect(source.preview('reader')).toBeUndefined();
    const pending = source.list();
    CacheManager.invalidate();
    await pending;
    expect(source.preview('reader')).toBeUndefined();
  });

  it(kind + ' removes a preview after a 404, including its alias', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok([row]))
      .mockResolvedValueOnce(Response.json({ success: false }, { status: 404 })));
    await source.list();
    await act(async () => root.render(createElement(Page)));
    expect(container.textContent).toBe('missing');
    expect(source.preview('reader')).toBeUndefined();
    expect(source.preview('123')).toBeUndefined();
  });
}
