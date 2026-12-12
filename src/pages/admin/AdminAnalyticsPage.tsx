import { useEffect, useMemo, useState } from 'react';
import { analyticsApi } from '@/services/api';
import type { AnalyticsData, TrafficRow } from '@/services/api/types';
import {
  ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, Line,
} from 'recharts';
import { BarChart3, RefreshCw, Loader2, AlertTriangle } from 'lucide-react';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

const fmt = (n: number) => (Number.isFinite(n) ? compact.format(n) : '0');
const fmtBytes = (n: number) => {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return `${(n / Math.pow(1024, i)).toFixed(i >= 2 ? 2 : 0)} ${units[i]}`;
};
const shortDay = (date: string) => new Date(date).toLocaleDateString('en', {
  timeZone: 'UTC', month: 'short', day: 'numeric',
});
const range = ({ start, end }: AnalyticsData['windows']['current']) => `${start} – ${end} UTC`;
const percent = (n: number, total: number) => total ? (100 * n / total).toFixed(1) + '%' : '—';
const delta = (n: number, previous?: number) => {
  if (previous == null) return 'No comparison';
  if (!previous) return n ? 'Up from zero' : 'No change';
  const change = 100 * (n - previous) / previous;
  return (change > 0 ? '+' : '') + change.toFixed(1) + '%';
};

const chartTooltipStyle = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--divider)',
  borderRadius: '12px',
  color: 'var(--text-primary)',
  fontSize: '12px',
};

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 rounded-xl border p-4 ${className}`} style={{ background: 'var(--bg-surface)', borderColor: 'var(--divider)' }}>
      {children}
    </div>
  );
}

function CardTitle({ icon, children, note }: { icon: React.ReactNode; children: React.ReactNode; note?: string }) {
  return (
    <div className="flex items-center flex-wrap gap-2 mb-4">
      {icon}
      <h3 className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>{children}</h3>
      {note && <span className="text-[11px] rounded-full px-2 py-0.5" style={{ background: 'var(--chip-bg)', color: 'var(--text-secondary)' }}>{note}</span>}
    </div>
  );
}

function Ranking({ title, rows, note, bytes = false }: {
  title: string;
  rows: Array<Pick<TrafficRow, 'name' | 'requests'> & { bytes?: number }> | null;
  note: string;
  bytes?: boolean;
}) {
  const max = Math.max(1, ...(rows ?? []).map(row => row.requests));
  return <Card>
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <span className="text-xs">Requests</span>
    </div>
    <p className="text-xs mt-1 mb-4">{note}</p>
    {!rows ? <p className="text-sm">Unavailable for this query or plan.</p>
      : !rows.length ? <p className="text-sm">No matching rows returned.</p>
      : <ol className="space-y-3">
        {rows.map(({ name, requests, bytes: size }) => <li key={name}>
          <div className="flex justify-between flex-wrap gap-1 text-xs mb-1">
            <span className="break-all text-[var(--text-primary)]">{name}</span>
            <span className="tabular-nums" title={requests.toLocaleString()}>{fmt(requests)}{bytes && size != null && ' · ' + fmtBytes(size)}</span>
          </div>
          <div className="h-1 rounded-full bg-[var(--chip-bg)]">
            <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: percent(requests, max) }} />
          </div>
        </li>)}
      </ol>}
  </Card>;
}

const metrics = [
  ['avgDailyUniques', 'Avg. daily unique IPs', fmt],
  ['requests', 'Requests', fmt],
  ['pageViews', 'Page views', fmt],
  ['threats', 'Threats', fmt],
  ['bytes', 'Bandwidth', fmtBytes],
  ['cachedBytes', 'Served from cache', fmtBytes],
  ['cachedRequests', 'Cached requests', fmt],
  ['encryptedRequests', 'Encrypted requests', fmt],
] as const;

export function AdminAnalyticsPage() {
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const data = result?.days === days ? result : null;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    analyticsApi.overview(days).then(value => {
      if (active) setResult(value);
    }).catch(err => {
      if (active) setError(err.message || 'Failed to load analytics');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [days, refresh]);

  const chartSeries = useMemo(() => data?.series.map(d => ({ ...d, label: shortDay(d.date) })) ?? [], [data]);
  const classified = data?.threatPathing.reduce((sum, item) => sum + item.requests, 0) ?? 0;

  return (
    <div className="min-w-0 text-[var(--text-secondary)]">
      {/* Header + range switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <BarChart3 className="w-7 h-7" style={{ color: 'var(--brand)' }} />
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>Analytics</h1>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>miyomi.app · Complete days in UTC</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d} aria-pressed={days === d}
              onClick={() => setDays(d)}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors"
              style={{
                background: days === d ? 'var(--chip-bg)' : 'var(--bg-surface)',
                color: 'var(--text-primary)',
                borderColor: days === d ? 'var(--brand)' : 'var(--divider)',
              }}
            >
              {d} days
            </button>
          ))}
          <button
            onClick={() => setRefresh(v => v + 1)}
            disabled={loading}
            className="p-2 rounded-lg border transition-colors disabled:opacity-50"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--divider)', color: 'var(--text-secondary)' }}
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl flex items-start gap-3 border bg-red-500/10 border-red-500/20" style={{ color: 'var(--destructive)' }}>
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium">{error}</p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {data ? 'Showing the last successful result.' : 'Retry or check Cloudflare access.'}
            </p>
          </div>
        </div>
      )}

      {data && (
        <>
          <p className="text-xs mb-3">{range(data.windows.current)} · {data.series.length} of {days} days reported
            {data.previous ? ' · Compared with ' + range(data.windows.previous) : ' · Previous period incomplete or unavailable'}
          </p>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
            {metrics.map(([key, label, format]) => <Card key={key}>
              <div className="text-xs">{label}</div>
              <div className="text-lg sm:text-xl break-words font-semibold my-1 text-[var(--text-primary)] tabular-nums" title={data.totals[key].toLocaleString()}>
                {format(data.totals[key])}
              </div>
              <span className="text-xs">{delta(data.totals[key], data.previous?.[key])}</span>
            </Card>)}
          </div>
          <div className="text-xs mb-6 space-y-2">
            <p>Daily unique IPs are averaged across reported days. Returning visitors and automation may be included.</p>
            <p className="text-[var(--text-primary)]">Cache served {percent(data.totals.cachedBytes, data.totals.bytes)} of bandwidth
              {' · '}{percent(data.totals.cachedRequests, data.totals.requests)} of requests</p>
            {data.spikes.length > 0 && <p>Review {data.spikes.map(shortDay).join(', ')}. Requests reached at least three times the daily median. Check for popular links or automated fetching.</p>}
          </div>
          {/* Traffic over time */}
          <Card className="mb-6">
            <CardTitle icon={<BarChart3 className="w-4 h-4" style={{ color: 'var(--brand)' }} />}>
              Traffic ({days} days)
            </CardTitle>
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={chartSeries} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gReqs" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366F1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gViews" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22C55E" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#22C55E" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--divider)" />
                <XAxis dataKey="label" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} tickLine={false} axisLine={{ stroke: 'var(--divider)' }} />
                <YAxis yAxisId="left" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} tickLine={false} axisLine={false} width={44} tickFormatter={fmt} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} tickLine={false} axisLine={false} width={44} tickFormatter={fmt} />
                <Tooltip contentStyle={chartTooltipStyle} formatter={(v: any, name: any) => [fmt(Number(v)), name]} />
                <Legend wrapperStyle={{ fontSize: 12, color: 'var(--text-secondary)' }} />
                <Area yAxisId="left" type="monotone" dataKey="requests" name="Requests" stroke="#6366F1" strokeWidth={2} fill="url(#gReqs)" />
                <Area yAxisId="right" type="monotone" dataKey="pageViews" name="Page views" stroke="#22C55E" strokeWidth={2} fill="url(#gViews)" />
                <Line yAxisId="right" type="monotone" dataKey="uniques" name="Daily unique IPs" stroke="#F59E0B" strokeWidth={2} strokeDasharray="5 4" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
            <Ranking title="Countries" note={range(data.windows.current)} rows={data.countries.map(c => {
              try { return { ...c, name: regionNames.of(c.code) || c.code }; }
              catch { return { ...c, name: c.code }; }
            })} />
            <Ranking title="Threat categories" rows={data.threatPathing}
              note={`${fmt(classified)} requests categorized by Cloudflare · ${fmt(data.totals.threats)} total threats. Categories may be incomplete.`} />
          </div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Recent traffic</h2>
          <p className="text-xs mt-1 mb-4">Last 7 complete days · {range(data.windows.recent)} · Sampled client requests across the zone. Includes automation.</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.adaptive.bots?.length
              ? <Ranking title="Bot classifications" rows={data.adaptive.bots} note="Cloudflare verdicts. Unclassified traffic may include people and bots." />
              : <Ranking title="Self-reported crawlers" rows={data.adaptive.reportedCrawlers} note="Cloudflare verdicts unavailable. Browser names are unverified and cannot establish human traffic." />}
            <Ranking title="Blocks and challenges" rows={data.adaptive.actions} note="Security actions on requests. These counts can differ from threat totals." />
            <Ranking title="Top public pages" rows={data.adaptive.pages} bytes note="Successful requests to page routes. In-app navigation may not request a new document." />
            <Ranking title="Top images" rows={data.adaptive.images} bytes note="Successful image requests and bandwidth. Includes social previews." />
            <Ranking title="External image referrers" rows={data.adaptive.referrers} bytes note="Hosts seen among top path and referrer pairs. Embeds, previews and shared links can all appear here." />
            <Ranking title="Potential scraping activity" rows={data.adaptive.automatedPaths} note="Successful public paths with bot scores of 1–29. Review repeated fetching before acting. Legitimate crawlers may appear." />
            <Ranking title="Browsers" rows={data.adaptive.browsers} note="Reported browser families can be spoofed." />
            <Ranking title="Devices" rows={data.adaptive.devices} note="Device type inferred from client headers." />
            <Ranking title="Operating systems" rows={data.adaptive.oss} note="Unknown means Cloudflare could not identify the OS." />
          </div>
        </>
      )}
      {loading && !data && <div role="status" className="flex gap-2 items-center text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />Loading analytics…
      </div>}
    </div>
  );
}
