// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchAnalytics, mapZoneAnalytics, reportingWindows } from '../worker/routes/admin/analytics';
import { AdminAnalyticsPage } from '../src/pages/admin/AdminAnalyticsPage';
import { analyticsApi } from '../src/services/api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const series = Array.from({ length: 7 }, (_, index) => ({
  dimensions: { date: '2026-01-0' + (index + 1) },
  uniq: { uniques: 100 },
  sum: {
    bytes: 200, cachedBytes: 150, requests: index ? 100 : 500, threats: 15,
    threatPathingMap: [{ threatPathingName: 'bic.ban.unknown', requests: 1 }],
  },
}));

it.each([7, 14, 30])('compares adjacent complete UTC windows of %i days', days => {
  const { current, previous, recent } = reportingWindows(days, Date.parse('2026-01-08T23:59:00Z'));
  expect(recent).toEqual({ start: '2026-01-01', end: '2026-01-07' });
  expect(current.end).toBe(recent.end);
  expect(Date.parse(current.start) - Date.parse(previous.end)).toBe(86400000);
  expect(Date.parse(current.end) - Date.parse(previous.end)).toBe(days * 86400000);
});

it('averages daily unique counts and keeps incomplete periods and threat details distinct', () => {
  const result = mapZoneAnalytics({ series, previous: series.slice(1) }, 7);
  expect(result.totals.avgDailyUniques).toBe(100);
  expect(result.totals.threats).toBe(105);
  expect(result.threatPathing[0].requests).toBe(7);
  expect(result.spikes).toEqual(['2026-01-01']);
  expect(result.previous).toBeNull();
  expect(mapZoneAnalytics({ series, previous: series }, 7).previous).toEqual(result.totals);
});

it('keeps assets, API calls and admin paths out of the public page list', () => {
  const paths = ['/', '/extensions', '/blog/slug', '/og/apps/app.PNG', '/admin/settings',
    '/.well-known/assetlinks.json', '/api/users', '/software/app.json', '/cdn-cgi/test']
    .map(clientRequestPath => ({ dimensions: { clientRequestPath }, count: 8 }));
  const links = ['external.test', 'external.test', 'miyomi.app', 'cdn.miyomi.app', '']
    .map(clientRefererHost => ({ dimensions: { clientRefererHost, clientRequestPath: '/image.webp' }, count: 10 }));
  const actions = ['block', 'managed_challenge', 'allow'].map(securityAction => ({ dimensions: { securityAction }, count: 4 }));
  const { adaptive } = mapZoneAnalytics({ series, paths, links, actions, automated: paths, oss: [{ count: 4 }] }, 7);
  expect(adaptive.pages?.map(p => p.name)).toEqual(['/', '/extensions', '/blog/slug']);
  expect(adaptive.automatedPaths).toEqual(adaptive.pages);
  expect(adaptive.images?.map(p => p.name)).toEqual(['/og/apps/app.PNG']);
  expect(adaptive.referrers).toEqual([{ name: 'external.test', requests: 20, bytes: 0 }]);
  expect(adaptive.oss?.[0].name).toBe('Unknown');
  expect(adaptive.bots).toBeNull();
  expect(adaptive.actions?.map(a => a.name)).toEqual(['block', 'managed_challenge']);
});

it('keeps the overview usable when optional Cloudflare fields are denied', async () => {
  const windows: number[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_, init) => {
    const { query, variables } = JSON.parse(init.body);
    if (query.includes('query Recent')) {
      windows.push(Date.parse(variables.end) - Date.parse(variables.start));
      return Response.json({ errors: [{ message: 'permission denied' }] });
    }
    return Response.json({ data: { viewer: { zones: [{ series }] } } });
  }));
  const result = await fetchAnalytics('mock', 'zone', 7);
  expect(result.totals.avgDailyUniques).toBe(100);
  expect(new Set(windows)).toEqual(new Set([7 * 86400000]));
  expect(result.adaptive.images).toBeNull();
  expect(result.previous).toEqual(result.totals);
});

it('separates unverified crawler names from Cloudflare verdicts and unknown browsers', () => {
  const browsers = ['TwitterBot', 'Chrome', 'Unknown'].map(userAgentBrowser => ({
    dimensions: { userAgentBrowser }, count: 11,
  }));
  const { adaptive } = mapZoneAnalytics({ series, browsers }, 7);
  expect(adaptive.reportedCrawlers?.map(r => r.name)).toEqual(['TwitterBot']);
  expect(adaptive.bots).toBeNull();
  expect(adaptive.browsers).toHaveLength(3);
});

it('rejects missing zone data instead of reporting zero traffic', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ data: { viewer: { zones: [] } } })));
  await expect(fetchAnalytics('mock', 'zone', 7)).rejects.toThrow('unavailable');
});

it('ignores stale range responses and renders cache and availability labels', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  const node = document.createElement('div');
  const root = createRoot(node);
  let finish!: () => void;
  vi.spyOn(analyticsApi, 'overview')
    .mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(mapZoneAnalytics({ series }, 7)); }))
    .mockResolvedValueOnce(mapZoneAnalytics({ series }, 30));
  try {
    await act(async () => root.render(createElement(AdminAnalyticsPage)));
    await act(async () => node.querySelectorAll('button')[2].click());
    await act(async () => finish());
    expect(node.textContent).toContain('7 of 30 days reported');
    expect(node.textContent).toContain('75.0%');
    expect(node.textContent).toContain('Unavailable for this query or plan');
    expect(node.textContent).not.toMatch(/NaN|Infinity/);
  } finally {
    await act(async () => root.unmount());
  }
});
