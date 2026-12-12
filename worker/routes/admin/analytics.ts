import { Hono } from 'hono';
import { fail, ok, requireAdmin, requireMinRole, type AppEnv } from '../../lib/http.ts';

import type { AnalyticsData, TrafficRow } from '../../../src/services/api/types.ts';

export const analyticsRouter = new Hono<AppEnv>();
const DAY = 86_400_000;

export function reportingWindows(days: number, now = Date.now()) {
  const end = Math.floor(now / DAY) * DAY;
  const date = (offset: number) => new Date(end - offset * DAY).toISOString().slice(0, 10);
  return {
    current: { start: date(days), end: date(1) },
    previous: { start: date(days * 2), end: date(days + 1) },
    recent: { start: date(7), end: date(1) },
  };
}

const daily = `query Daily($zone: String!, $start: Date!, $end: Date!) {
  viewer {
    zones(filter: { zoneTag: $zone }) {
      series: httpRequests1dGroups(filter: { date_geq: $start, date_leq: $end }, limit: 10000, orderBy: [date_ASC]) {
        dimensions { date }
        uniq { uniques }
        sum {
          requests pageViews bytes cachedRequests cachedBytes threats
          encryptedRequests encryptedBytes
          countryMap { clientCountryName requests bytes threats }
          threatPathingMap { threatPathingName requests }
        }
      }
    }
  }
}`;

// Only static, internal field lists enter these queries. Keep plan-dependent
// dimensions isolated so a denied field cannot break the daily overview.
function groups(name: string, dimensions: string, limit = 100, filter = '') {
  return `${name}: httpRequestsAdaptiveGroups(
    filter: { datetime_geq: $start, datetime_lt: $end, requestSource: "eyeball" ${filter} }
    limit: ${limit}, orderBy: [count_DESC]
  ) { dimensions { ${dimensions} } count sum { edgeResponseBytes } }`;
}

function adaptive(fields: string) {
  return `query Recent($zone: String!, $start: DateTime!, $end: DateTime!) {
    viewer { zones(filter: { zoneTag: $zone }) { ${fields} } }
  }`;
}

const clients = adaptive([
  groups('browsers', 'userAgentBrowser'),
  groups('devices', 'clientDeviceType'),
  groups('oss', 'userAgentOS'),
].join('\n'));

interface CfRow {
  count?: number;
  dimensions?: Record<string, string>;
  sum?: Record<string, unknown>;
  uniq?: Record<string, unknown>;
}

/** Aggregate map-elements (countryMap/threatPathingMap) across days. */
function aggregateMaps<T>(
  series: CfRow[],
  field: string,
  keyOf: (entry: Record<string, unknown>) => string | null,
  metrics: Array<[string, (e: Record<string, unknown>) => number]>,
): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  for (const day of series) {
    const entries = (day.sum?.[field] ?? []) as Array<Record<string, unknown>>;
    for (const entry of entries) {
      const key = keyOf(entry);
      if (!key) continue;
      const bucket = out.get(key) ?? {};
      for (const [name, fn] of metrics) bucket[name] = (bucket[name] ?? 0) + (fn(entry) ?? 0);
      out.set(key, bucket);
    }
  }
  return out;
}

const sortDesc = (map: Map<string, Record<string, number>>, metric: string) =>
  [...map.entries()].sort((a, b) => (b[1][metric] ?? 0) - (a[1][metric] ?? 0));

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

type Zone = Record<string, CfRow[]>;

function summarize(rows: CfRow[]) {
  const series = rows.map((r) => ({
    date: r.dimensions?.date ?? '',
    uniques: num(r.uniq?.uniques),
    requests: num(r.sum?.requests),
    pageViews: num(r.sum?.pageViews),
    bytes: num(r.sum?.bytes),
    cachedRequests: num(r.sum?.cachedRequests),
    cachedBytes: num(r.sum?.cachedBytes),
    encryptedRequests: num(r.sum?.encryptedRequests),
    encryptedBytes: num(r.sum?.encryptedBytes),
    threats: num(r.sum?.threats),
  }));

  const sumOf = (metric: Exclude<keyof typeof series[number], 'date'>) =>
    series.reduce((acc, r) => acc + r[metric], 0);

  const totals = {
    avgDailyUniques: series.length ? sumOf('uniques') / series.length : 0,
    requests: sumOf('requests'),
    pageViews: sumOf('pageViews'),
    bytes: sumOf('bytes'),
    cachedRequests: sumOf('cachedRequests'),
    cachedBytes: sumOf('cachedBytes'),
    encryptedRequests: sumOf('encryptedRequests'),
    threats: sumOf('threats'),
  };
  return { series, totals };
}

const image = /\.(?:avif|gif|jpe?g|png|svg|webp|ico|bmp)$/i;
const page = /^\/(?:software|extensions|guides|blog)(?:\/[^/]+)?\/?$|^\/(?:about|donate|faq|search|contribute|submit-guide|privacy-policy)?\/?$/i;

function ranked(rows: CfRow[] | undefined, key: (r: CfRow) => string | undefined, limit = 12) {
  if (!rows) return null;
  const counts = new Map<string, TrafficRow>();
  for (const row of rows) {
    const name = key(row);
    if (!name) continue;
    const item = counts.get(name) ?? { name, requests: 0, bytes: 0 };
    item.requests += num(row.count);
    item.bytes += num(row.sum?.edgeResponseBytes);
    counts.set(name, item);
  }
  return [...counts.values()].sort((a, b) => b.requests - a.requests).slice(0, limit);
}

export function mapZoneAnalytics(zone: Zone, days: number, windows = reportingWindows(days)): AnalyticsData {
  const { series, totals } = summarize(zone.series);
  const complete = series.length === days && zone.previous?.length === days;
  const previous = complete ? summarize(zone.previous).totals : null;
  const countries = sortDesc(
    aggregateMaps(zone?.series ?? [], 'countryMap', (e) => (typeof e.clientCountryName === 'string' ? e.clientCountryName : null), [
      ['requests', (e) => num(e.requests)],
      ['bytes', (e) => num(e.bytes)],
      ['threats', (e) => num(e.threats)],
    ]),
    'requests',
  ).slice(0, 12).map(([code, v]) => ({ code, requests: v.requests, bytes: v.bytes, threats: v.threats }));

  const threatPathing = sortDesc(
    aggregateMaps(zone?.series ?? [], 'threatPathingMap', (e) => (typeof e.threatPathingName === 'string' ? e.threatPathingName : null), [
      ['requests', (e) => num(e.requests)],
    ]),
    'requests',
  ).map(([name, v]) => ({ name, requests: v.requests }));

  const path = (r: CfRow) => r.dimensions?.clientRequestPath?.split(/[?#]/)[0] || '';
  const dim = (key: string) => (r: CfRow) => r.dimensions?.[key] || 'Unknown';
  const referrers = ranked(zone.links, r => {
    if (!image.test(path(r))) return;
    const host = r.dimensions?.clientRefererHost?.toLowerCase().replace(/\.$/, '');
    if (!host || !host.includes('.') || host === 'miyomi.app' || host.endsWith('.miyomi.app')) return;
    return host;
  });
  const publicPath = (r: CfRow) => {
    const value = path(r);
    if (page.test(value) && !/\.[^/]+\/?$/.test(value)) return value;
  };
  const reportedCrawlers = ranked(zone.browsers, r => {
    const family = r.dimensions?.userAgentBrowser || '';
    return /bot|spider|crawler|facebookexternalhit/i.test(family) ? family : undefined;
  });
  const baseline = series.map(d => d.requests).sort((a, b) => a - b);
  const middle = Math.floor(baseline.length / 2);
  const median = baseline.length % 2 ? baseline[middle] : (baseline[middle - 1] + baseline[middle]) / 2;
  const spikes = median > 0 ? series.filter(d => d.requests >= median * 3).map(d => d.date) : [];
  return {
    days, windows, totals, previous, series, countries, threatPathing, spikes,
    adaptive: {
      pages: ranked(zone.paths, publicPath),
      automatedPaths: ranked(zone.automated, publicPath),
      images: ranked(zone.paths, r => image.test(path(r)) ? path(r) : undefined),
      referrers,
      devices: ranked(zone.devices, dim('clientDeviceType')),
      browsers: ranked(zone.browsers, dim('userAgentBrowser')),
      oss: ranked(zone.oss, dim('userAgentOS')),
      reportedCrawlers,
      bots: ranked(zone.bots, dim('botManagementDecision')),
      actions: ranked(zone.actions, r => {
        const action = r.dimensions?.securityAction;
        return action && /^(block|(?:managed_?|js_?)?challenge)$/i.test(action) ? action : undefined;
      }),
    },
  };
}

export async function fetchAnalytics(token: string, zone: string, days: number) {
  const windows = reportingWindows(days);
  const recent = {
    start: windows.recent.start + 'T00:00:00Z',
    end: new Date(Date.parse(windows.recent.end) + DAY).toISOString(),
  };
  async function query(query: string, range = recent): Promise<Zone> {
    const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { zone, ...range } }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Cloudflare request failed');
    }
    const body = await response.json() as { errors?: unknown[]; data?: { viewer?: { zones?: Zone[] } } };
    const result = body.data?.viewer?.zones?.[0];
    if (body.errors?.length || !result) throw new Error('Cloudflare data unavailable');
    return result;
  }

  const optional = (request: Promise<Zone>) => request.catch((): Zone => ({}));
  const [current, prior, detail, paths, bots, security, links, automated] = await Promise.all([
    query(daily, windows.current),
    optional(query(daily, windows.previous)),
    optional(query(clients)),
    optional(query(adaptive(groups('paths', 'clientRequestPath', 5000,
      'edgeResponseStatus_geq: 200, edgeResponseStatus_lt: 300')))),
    optional(query(adaptive(groups('bots', 'botManagementDecision')))),
    optional(query(adaptive(groups('actions', 'securityAction')))),
    optional(query(adaptive(groups('links', 'clientRefererHost clientRequestPath', 2500,
      'edgeResponseStatus_geq: 200, edgeResponseStatus_lt: 300')))),
    // Bot scores 1–29 cover automated and likely automated requests. Zero is unscored.
    optional(query(adaptive(groups('automated', 'clientRequestPath', 1000,
      'botScore_geq: 1, botScore_leq: 29, edgeResponseStatus_geq: 200, edgeResponseStatus_lt: 300')))),
  ]);
  if (!current.series?.length) throw new Error('No daily data');
  return mapZoneAnalytics({ ...current, previous: prior.series, ...detail, ...paths, ...bots, ...security, ...links, ...automated }, days, windows);
}

analyticsRouter.get('/', requireAdmin(), requireMinRole('admin'), async (c) => {
  try {
    const env = c.env as { CF_API_TOKEN?: string; CF_ZONE_ID?: string };
    const token = env.CF_API_TOKEN;
    const zoneId = env.CF_ZONE_ID;
    if (!token || !zoneId) return fail(c, 500, 'Cloudflare analytics credentials not configured');

    const range = Number(c.req.query('days'));
    const days = range === 14 || range === 30 ? range : 7;
    c.header('Cache-Control', 'private, no-store');
    return ok(c, await fetchAnalytics(token, zoneId, days));
  } catch {
    return fail(c, 502, 'Cloudflare analytics unavailable. Check the zone, token permissions and query limits.');
  }
});
