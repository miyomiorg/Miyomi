import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AdminButton } from '@/components/admin/AdminFormElements';
import { AppScreenEditor } from '@/components/admin/AppScreenEditor';
import { useResourceAccess } from '@/hooks/useAdmin';
import { invalidateTableCache } from '@/hooks/useAdminCache';
import { saveScreens, type DraftScreen } from '@/lib/prepareScreenshot';
import { http } from '@/services/api/http';
import { findScreens, type Candidate } from '@/services/api/screenshotDiscovery';

type Row = {
  id: string; name: string; repo: string | null; site: string | null; version: string;
  urls: string[]; website: string[]; pending: boolean; failed: boolean;
};
const base = '/admin/app-screens';
const load = () => http.get<Row[]>(base + '/queue');
type Group = 'Ready' | 'Queued' | 'Manual' | 'Later';

export function ScreenReviewPage() {
  const { canWrite, hasPermission } = useResourceAccess('screenshots');
  const canRead = hasPermission('screenshots', 'read');
  const [rows, setRows] = useState<Row[]>();
  const [web, setWeb] = useState<Record<string, Candidate[]>>({});
  const [later, setLater] = useState<string[]>([]);
  const [group, setGroup] = useState<Group>('Ready');
  const [id, setId] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const scan = useRef<AbortController>();
  const [items, setItems] = useState<DraftScreen[]>([]);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const locked = busy || saving || items.length > 0;

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    load().then(result => { if (active) setRows(result); })
      .catch(() => { if (active) setError('Could not load the review queue.'); });
    return () => { active = false; scan.current?.abort(); };
  }, [canRead]);

  const groups: Record<Group, Row[]> = { Ready: [], Queued: [], Manual: [], Later: [] };
  for (const row of rows ?? []) {
    const target = later.includes(row.id) ? 'Later' : row.urls.length || row.website?.length || web[row.site ?? '']?.length
      ? 'Ready' : row.pending ? 'Queued' : 'Manual';
    groups[target].push(row);
  }
  const list = groups[group];
  const current = list.find(row => row.id === id) ?? list[0];
  const website = current?.site ? web[current.site] : undefined;
  const choices = useMemo<Candidate[]>(() => current?.urls.length
    ? current.urls.map((url, i) => ({
      url: url.startsWith('https://raw.githubusercontent.com/') ? url :
        '/api/admin/app-screens/preview/' + encodeURIComponent(current.id) + '/' + i,
      source: 'GitHub',
    }))
    : website ?? current?.website?.map(url => ({ url, source: 'Website' })) ?? [], [current, website]);

  async function check() {
    if (scan.current || !rows) return;
    const ctrl = new AbortController();
    scan.current = ctrl;
    setError('');
    try {
      let latest = rows;
      let remaining = latest.filter(r => r.pending).length;
      while (remaining && !ctrl.signal.aborted) {
        setProgress(remaining + ' GitHub checks left');
        const result = await http.post<{ checked: number }>(base + '/scan');
        if (!result.checked || ctrl.signal.aborted) break;
        remaining = Math.max(0, remaining - result.checked);
        if (remaining > 0) await new Promise(resolve => setTimeout(resolve, 1000));
      }
      latest = await load();
      setRows(latest);
      if (ctrl.signal.aborted) return;
      setGroup('Ready');
      setId('');
      // Only the editor's browser contacts official websites. Some sites block
      // cross-origin requests, so leave uploads available for every result.
      const sites = [...new Set(latest.flatMap(r =>
        r.site && !r.urls.length && !r.website?.length && !r.pending && !web[r.site] ? [r.site] : []))];
      for (const [index, site] of sites.entries()) {
        if (ctrl.signal.aborted) return;
        setProgress('Checking websites · ' + (index + 1) + ' / ' + sites.length);
        const matches = await findScreens('', site, AbortSignal.any([ctrl.signal, AbortSignal.timeout(6000)]));
        if (ctrl.signal.aborted) return;
        if (matches.length) await http.post(base + '/scan/website', { site, urls: matches.map(match => match.url) });
        setWeb(old => ({ ...old, [site]: matches }));
      }
      if (!ctrl.signal.aborted) toast.success('Scan complete. Review the matches before publishing.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan paused. Please retry.');
    } finally {
      scan.current = undefined;
      setProgress('');
    }
  }

  async function approve() {
    if (!current || !items.length || saving) return;
    setSaving(true);
    setError('');
    try {
      const screenshots = await saveScreens(items, current.id);
      await http.put(base + '/approve/' + current.id, { screenshots, version: current.version });
      invalidateTableCache('apps');
      setRows(old => old?.filter(row => row.id !== current.id));
      setItems([]);
      setId('');
      toast.success('Published screenshots for ' + current.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not publish the gallery.');
    } finally { setSaving(false); }
  }

  if (!canRead) return <p>Screenshot review access required.</p>;
  return (
    <div className="mx-auto max-w-3xl space-y-5" style={{ color: 'var(--text-primary)' }}>
      {hasPermission('apps', 'read') && <Link to="/admin/apps" className="text-sm underline">Back to apps</Link>}
      <h1 className="text-2xl font-bold">Screenshot review</h1>
      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        GitHub checks run in the background for published apps without screenshots.
        {canWrite && 'Scan now to finish sooner and check linked websites in this tab.'}
      </p>
      {rows && <>
        <div className="flex flex-wrap items-center gap-3">
          {canWrite && (progress ? <AdminButton variant="secondary" onClick={() => scan.current?.abort()}>Stop scan</AdminButton> :
            <AdminButton variant="secondary" disabled={locked || !rows.length} onClick={check}>Scan now</AdminButton>)}
          <span role="status" className="text-sm">{progress || rows.length + ' apps without screenshots'}</span>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Review filters" role="group">
          {(Object.keys(groups) as Group[]).map(key =>
            <AdminButton key={key} variant={key === group ? 'primary' : 'secondary'} aria-pressed={key === group}
              disabled={locked} onClick={() => { setGroup(key); setId(''); }}>{key} · {groups[key].length}</AdminButton>)}
        </div>
        {progress ? <p className="text-sm">You can stop and review completed checks at any time.</p> : current ? <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select className="min-w-0 flex-1 rounded-xl p-3 border" aria-label="App to review" value={current.id}
              style={{ background: 'var(--bg-elev-1)', borderColor: 'var(--divider)' }}
              disabled={locked} onChange={e => setId(e.target.value)}>
              {list.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
            <AdminButton variant="secondary" disabled={locked} onClick={() => {
              setLater(old => group === 'Later' ? old.filter(x => x !== current.id) : [...old, current.id]);
              setId('');
            }}>{group === 'Later' ? 'Return to queue' : 'Skip for now'}</AdminButton>
          </div>
          {!choices.length && <p className="text-sm">{current.pending ? 'Waiting for a GitHub check.' : current.failed ?
            'GitHub was unavailable. We’ll retry tomorrow.' : 'No accessible matches yet. Try a deeper search or upload your own.'}</p>}
          {current.urls.some(url => /\.gif$/i.test(url)) && <p className="text-sm">
            This is a still from a demo. Forks sometimes reuse demos. Check that it shows {current.name} before approving.
          </p>}
          <AppScreenEditor key={current.id} name={current.name} repo={current.repo ?? ''} site={current.site ?? ''}
            suggestions={choices} items={items} onChange={setItems} onBusy={setBusy} disabled={!canWrite || saving} />
          {canWrite && <>
          {!!items.length && <p className="text-sm break-words">Publish {items.length} {items.length === 1 ? 'screenshot' : 'screenshots'} on {current.name}?</p>}
          <div className="flex flex-wrap gap-2">
            <AdminButton disabled={!items.length || busy || saving || !!progress} onClick={approve}>
              {saving ? 'Publishing…' : 'Approve & publish'}
            </AdminButton>
            {!!items.length && <AdminButton variant="secondary" disabled={busy || saving} onClick={() => setItems([])}>Discard selection</AdminButton>}
          </div>
          </>}
        </> : <p>{group === 'Ready' ? 'No matches ready. Run a scan or check back later.' : 'No apps in this group.'}</p>}
      </>}
      {error && <p role="alert">{error} <button className="underline" onClick={() => window.location.reload()}>Reload queue</button></p>}
      {!rows && !error && <p role="status">Loading review queue…</p>}
    </div>
  );
}
