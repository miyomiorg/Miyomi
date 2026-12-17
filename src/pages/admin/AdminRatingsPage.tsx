import { useEffect, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { http } from '@/services/api/http';
import { AdminButton, AdminInput, AdminSelect } from '@/components/admin/AdminFormElements';

type Summary = { id: string; name: string; slug: string | null; counts: number[] };
type Kind = 'app' | 'extension';
const minimum = 5;
const pageSize = 25;

function summarize(row: Summary) {
  if (row.counts.length !== 5 || row.counts.some(n => !Number.isSafeInteger(n) || n < 0)) {
    throw new Error('Invalid star distribution');
  }
  const votes = row.counts.reduce((sum, n) => sum + n, 0);
  const points = row.counts.reduce((sum, n, i) => sum + (i + 1) * n, 0);
  return { ...row, votes, average: votes ? points / votes : 0 };
}

export function AdminRatingsPage() {
  const [kind, setKind] = useState<Kind>('app');
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<ReturnType<typeof summarize>[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [group, setGroup] = useState('top');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);

  useEffect(() => {
    let current = true;
    http.get<Summary[]>('/admin/ratings?type=' + kind).then(data => {
      if (!current) return;
      setRows(data.map(summarize));
      setState('ready');
    }).catch(() => { if (current) setState('error'); });
    return () => { current = false; };
  }, [kind, revision]);

  function refresh() {
    setState('loading');
    setRows([]);
    setLimit(pageSize);
    setRevision(n => n + 1);
  }

  const ranked = rows.filter(row => row.votes >= minimum);
  const few = rows.filter(row => row.votes > 0 && row.votes < minimum);
  const unrated = rows.filter(row => !row.votes);
  const pool = group === 'few' ? few : group === 'none' ? unrated : ranked;
  const term = query.trim().toLowerCase();
  const results = pool.filter(row => row.name.toLowerCase().includes(term)).sort((a, b) => {
    const order = group === 'bottom' ? a.average - b.average : group === 'top' ? b.average - a.average : 0;
    return order || b.votes - a.votes || a.name.localeCompare(b.name);
  });
  const total = rows.reduce((n, row) => n + row.votes, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5 text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Community Ratings</h1>
        <AdminButton variant="secondary" disabled={state === 'loading'} onClick={refresh}>
          <RefreshCw size={16} className="mr-2" /> Refresh
        </AdminButton>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">Read-only results for published listings. Rankings require at least {minimum} votes.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminSelect aria-label="Listing type" value={kind} onChange={e => {
          setKind(e.target.value as Kind); setQuery(''); setGroup('top'); refresh();
        }}>
          <option value="app">Apps</option>
          <option value="extension">Extensions</option>
        </AdminSelect>
        <AdminSelect aria-label="Rating group" value={group} onChange={e => { setGroup(e.target.value); setLimit(pageSize); }}>
          <option value="top">Highest rated</option>
          <option value="bottom">Lowest rated</option>
          <option value="few">1–{minimum - 1} votes</option>
          <option value="none">Unrated</option>
        </AdminSelect>
        <AdminInput aria-label="Search this group" type="search" placeholder="Search this group…" value={query}
          onChange={e => { setQuery(e.target.value); setLimit(pageSize); }} />
      </div>
      {state === 'loading' ? <p role="status">Loading ratings…</p> : state === 'error' ? (
        <p role="alert">Couldn’t load ratings. <button className="underline" onClick={refresh}>Retry</button></p>
      ) : !rows.length ? <p role="status">No published {kind}s yet.</p> : (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">{total.toLocaleString()} votes</strong>
            <span>{ranked.length} ranked</span><span>{few.length} below threshold</span><span>{unrated.length} unrated</span>
          </div>
          {!results.length ? <p role="status">{term ? 'No matches in this group.' : 'No listings in this group yet.'}</p> : (
            <div className="divide-y divide-[var(--divider)] rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)]">
              {results.slice(0, limit).map(row => (
                <article key={row.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a className="font-semibold [overflow-wrap:anywhere] hover:underline"
                      href={'/' + (kind === 'app' ? 'software' : 'extensions') + '/' + encodeURIComponent(row.slug || row.id)}>
                      {row.name}
                    </a>
                    {row.votes ? <span className="inline-flex items-center gap-2 text-sm tabular-nums">
                      <Star size={16} aria-hidden fill="currentColor" className="text-amber-500" />
                      <strong>{row.average.toFixed(2)} / 5</strong>
                      <span>{row.votes} {row.votes === 1 ? 'vote' : 'votes'}</span>
                    </span> : <span className="text-sm">Unrated</span>}
                  </div>
                  {row.votes > 0 && <details className="mt-2 text-sm text-[var(--text-secondary)]">
                    <summary className="w-fit cursor-pointer">Star breakdown<span className="sr-only"> for {row.name}</span></summary>
                    {[5, 4, 3, 2, 1].map(stars => (
                      <div key={stars} className="mt-2 flex items-center gap-3 tabular-nums">
                        <span className="w-14">{stars} {stars === 1 ? 'star' : 'stars'}</span>
                        <progress className="min-w-0 flex-1 accent-[var(--brand)]" aria-hidden max={row.votes} value={row.counts[stars - 1]} />
                        <span>{row.counts[stars - 1]}<span className="sr-only"> votes</span></span>
                      </div>
                    ))}
                  </details>}
                </article>
              ))}
            </div>
          )}
          {results.length > limit && <AdminButton variant="secondary" onClick={() => setLimit(n => n + pageSize)}>Show more</AdminButton>}
        </>
      )}
    </div>
  );
}
