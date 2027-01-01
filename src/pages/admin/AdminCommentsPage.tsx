import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminButton, AdminSelect, AdminInput } from '@/components/admin/AdminFormElements';
import { useAdmin } from '@/hooks/useAdmin';
import { discussionApi, providers, queues, type Queue, type ModerationPage } from '@/services/api/discussion';

const size = 25;
const defaults = { q: '', listing: '', reader: '', date: '', report: '', sort: 'newest' };
type Item = ModerationPage['items'][number];

export function AdminCommentsPage() {
  const { hasPermission } = useAdmin();
  const canRead = hasPermission('comments', 'read');
  const canWrite = hasPermission('comments', 'write');
  const canDelete = hasPermission('comments', 'delete');
  const [group, setGroup] = useState<Queue>('pending');
  const [filters, setFilters] = useState(defaults);
  const [query, setQuery] = useState(defaults);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => { setOffset(0); setQuery(filters); }, 250);
    return () => clearTimeout(timer);
  }, [filters]);
  function field(key: keyof typeof defaults) {
    return {
      value: filters[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        if (key === 'report' && event.target.value === 'blocked') setGroup('all');
        setFilters({ ...filters, [key]: event.target.value });
      },
    };
  }
  const [page, setPage] = useState<ModerationPage>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => setRevision(n => n + 1);

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setPage(undefined);
    setError('');
    discussionApi.queue(group, offset, query).then(result => {
      if (!active) return;
      if (!result.items.length && offset) setOffset(n => Math.max(0, n - size));
      else setPage(result);
    }).catch(() => { if (active) setError('Couldn’t load comments. Check your access or refresh.'); });
    return () => { active = false; };
  }, [canRead, group, offset, revision, query]);

  async function moderate(item: Item, action: string) {
    if (action === 'ban' && !confirm('Block this reader from participating on all listings? Existing posts will stay visible unless you reject them.')) return;
    if (action === 'delete' && !confirm('Permanently remove this text? Approved replies will be visible under a deleted comment.')) return;
    if (action === 'reject' && item.status === 'published' && !confirm('Hide this comment and its thread? You can approve it again later.')) return;
    setBusy(true);
    try {
      await discussionApi.moderate(item, action);
      refresh();
    } catch { setError('Couldn’t save this action. Refresh and try again.'); }
    finally { setBusy(false); }
  }

  if (!canRead) return <p>Comments access required.</p>;
  return <div className="space-y-4 text-[var(--text-primary)]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Comments</h1>
      <AdminButton variant="secondary" disabled={busy} onClick={refresh}><RefreshCw size={16} className="mr-2"/>Refresh</AdminButton>
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Comment queues">
      {queues.map(key => <AdminButton key={key} disabled={busy} aria-pressed={group === key}
        variant={key === group ? 'primary' : 'secondary'} onClick={() => { setGroup(key); setOffset(0); }}>
        {key[0].toUpperCase() + key.slice(1)} {page?.counts[key] ?? '…'}
      </AdminButton>)}
    </div>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="min-w-0 text-sm">Search comments<AdminInput type="search" {...field('q')} /></label>
      <label className="min-w-0 text-sm">App or extension<AdminInput {...field('listing')} /></label>
      <label className="min-w-0 text-sm">Reader alias<AdminInput {...field('reader')} /></label>
      <label className="min-w-0 text-sm">Submitted or edited (UTC)<AdminInput type="date" className="min-w-0" {...field('date')} /></label>
      <label className="min-w-0 text-sm">Activity<AdminSelect {...field('report')}>
        <option value="">Any activity</option><option value="yes">With reports</option>
        <option value="no">No reports</option><option value="blocked">Blocked readers</option>
      </AdminSelect></label>
      <label className="min-w-0 text-sm">Sort by<AdminSelect {...field('sort')}>
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        <option value="reports">Most reported</option>
      </AdminSelect></label>
    </div>
    <button className="text-sm underline min-h-11" onClick={() => setFilters(defaults)}>Reset filters</button>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading comments…</p>}
    {page && <>
      <p className="text-sm">Configured sign-ins · {page.providers.map(p => providers[p]).join(', ') || 'None'}</p>
      {!page.items.length && <p role="status">No comments in this queue.</p>}
      {page.items.map(item => <article key={item.id} className="space-y-3 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-4">
        <h2 className="font-semibold [overflow-wrap:anywhere]">{item.app || item.extension} · {item.app ? 'App' : 'Extension'} · {item.topic}</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Reader {item.alias} · {new Date(item.edited || item.created).toLocaleString()} · {item.reports} reports
           · {item.status}{item.edited && ' · Edited'}{item.banned && ' · Blocked'}
        </p>
        {item.parentBody && <blockquote className="border-l-2 pl-3 text-sm text-[var(--text-secondary)] [overflow-wrap:anywhere]">
          {item.parentHidden ? 'Parent hidden · Review the thread first' : 'Reply to'} · {item.parentBody}
        </blockquote>}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.body}</p>
        {(canWrite || canDelete) && <div className="flex flex-wrap gap-2">
          {item.status !== 'deleted' && <>
          {canWrite && item.reports > 0 && <AdminButton variant="secondary" disabled={busy} onClick={() => moderate(item, 'dismiss')}>Dismiss reports</AdminButton>}
          {canWrite && item.status !== 'published' && <AdminButton disabled={busy || item.banned || item.parentHidden}
            onClick={() => moderate(item, 'approve')}>Approve</AdminButton>}
          {canWrite && item.status !== 'rejected' && <AdminButton variant="secondary" disabled={busy}
            onClick={() => moderate(item, 'reject')}>Reject</AdminButton>}
          {canDelete && <AdminButton variant="destructive" disabled={busy}
            onClick={() => moderate(item, 'delete')}>Delete</AdminButton>}
          </>}
          {page.canBan && <AdminButton variant={item.banned ? 'secondary' : 'destructive'} disabled={busy}
            onClick={() => moderate(item, item.banned ? 'unban' : 'ban')}>
            {item.banned ? 'Unblock reader' : 'Block reader'}
          </AdminButton>}
        </div>}
      </article>)}
      {(offset > 0 || page.more) && <div className="flex gap-3">
        <AdminButton disabled={!offset || busy} variant="secondary" onClick={() => setOffset(offset - size)}>Previous</AdminButton>
        <AdminButton disabled={!page.more || busy} variant="secondary" onClick={() => setOffset(offset + size)}>Next</AdminButton>
      </div>}
    </>}
  </div>;
}
