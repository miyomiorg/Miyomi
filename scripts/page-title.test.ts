// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate, useLocation, type NavigateFunction } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { useDetailTitle, useRouteTitle } from '../src/hooks/usePageTitle';
import { detailTitle, routeTitle } from '../src/lib/pageTitle';
import { getDefaultSeo, injectSeoIntoHtml } from '../worker/routes/pages/seo';

it('updates the tab on navigation, cached returns and history traversal', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  let go: NavigateFunction;
  let loading = true;
  function Detail() {
    const { pathname } = useLocation();
    useDetailTitle('extensions', loading, 'Aidoku Community', pathname.endsWith('/custom') ? 'Custom SEO' : null);
    return null;
  }
  function Shell() {
    go = useNavigate();
    useRouteTitle();
    return useLocation().pathname.startsWith('/extensions/') ? createElement(Detail) : null;
  }
  const render = () => root.render(createElement(MemoryRouter, {
    initialEntries: ['/extensions/aidoku'],
  }, createElement(Shell)));
  const previous = document.title;
  try {
    document.title = 'Worker title';
    await act(render);
    expect(document.title).toBe('Worker title');
    loading = false;
    await act(render);
    expect(document.title).toBe('Aidoku Community Extension - Miyomi');
    await act(() => { go('/donate'); });
    expect(document.title).toBe('Donate - Miyomi');
    await act(() => { go('/extensions/aidoku'); });
    expect(document.title).toBe('Aidoku Community Extension - Miyomi');
    await act(() => { go('/extensions/custom'); });
    expect(document.title).toBe('Custom SEO');
    await act(() => { go(-1); });
    expect(document.title).toBe('Aidoku Community Extension - Miyomi');
    await act(() => { go(1); });
    expect(document.title).toBe('Custom SEO');
    await act(() => { go('/admin/blog-posts/123/edit'); });
    expect(document.title).toBe('Edit Blog Post - Miyomi Admin');
  } finally {
    await act(() => root.unmount());
    document.title = previous;
    vi.unstubAllGlobals();
  }
});

it.each([
  ['software', 'Example - Miyomi'], ['extensions', 'Example Extension - Miyomi'],
  ['guides', 'Example - Miyomi Guide'], ['blog', 'Example - Miyomi Blog'],
] as const)('uses the same title in HTML and React for %s', (kind, expected) => {
  const seo = getDefaultSeo({ SITE_URL: 'https://miyomi.app' } as any, '/' + kind);
  expect(seo.title).toBe(routeTitle('/' + kind));
  expect(detailTitle(kind, 'Example')).toBe(expected);
  expect(detailTitle(kind)).toBe('Page Not Found - Miyomi');
  const custom = 'A & B <test> $&';
  seo.title = detailTitle(kind, 'Example', custom);
  const html = injectSeoIntoHtml('<head><!--SEO_START--><!--SEO_END--></head>', seo);
  expect(new DOMParser().parseFromString(html, 'text/html').title).toBe(custom);
});

it('carries the API title through the extension loader on a client-side click', async () => {
  const { useExtension } = await import('../src/hooks/useExtension');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    success: true, data: { id: 'test-1', name: 'Aidoku', seoTitle: 'Aidoku Community Sources' },
  })));
  const root = createRoot(document.createElement('div'));
  const previous = document.title;
  let go: NavigateFunction;
  function Extension() {
    const { extension, loading } = useExtension('title-test');
    useDetailTitle('extensions', loading, extension?.name, extension?.seoTitle);
    return null;
  }
  function Shell() {
    go = useNavigate();
    useRouteTitle();
    return useLocation().pathname === '/' ? null : createElement(Extension);
  }
  try {
    await act(async () => root.render(createElement(MemoryRouter, {}, createElement(Shell))));
    await act(async () => { go('/extensions/title-test'); });
    expect(document.title).toBe('Aidoku Community Sources');
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    await act(() => root.unmount());
    document.title = previous;
    vi.unstubAllGlobals();
  }
});
