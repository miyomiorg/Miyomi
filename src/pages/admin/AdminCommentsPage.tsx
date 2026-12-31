import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AdminButton, AdminSelect } from '@/components/admin/AdminFormElements';
import { useAdmin } from '@/hooks/useAdmin';
import { discussionApi, providers, type ModerationPage } from '@/services/api/discussion';

const size = 25;

export function AdminCommentsPage() {
  const { hasPermission } = useAdmin();
  const canWrite = hasPermission('reports', 'write');
  const [group, setGroup] = useState('reported');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<ModerationPage>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = () => setRevision(n => n + 1);

  useEffect(() => {
    let active = true;
    setPage(undefined);
    setError('');
    discussionApi.queue(group, offset).then(result => {
      if (!active) return;
      if (!result.items.length && offset) setOffset(n => Math.max(0, n - size));
      else setPage(result);
    }).catch(() => { if (active) setError('Couldn’t load comments. Check your access or refresh.'); });
    return () => { active = false; };
  }, [group, offset, revision]);

  async function moderate(id: string, action: string) {
    if (action === 'ban' && !confirm('Block this reader from participating on all listings? Existing posts will stay visible unless you hide them.')) return;
    if (action === 'hide' && !confirm('Hide this comment and any replies from public view?')) return;
    setBusy(true);
    try {
      await discussionApi.moderate(id, action);
      refresh();
    } catch { setError('Couldn’t save this action. Refresh and try again.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4 text-[var(--text-primary)]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Comments</h1>
      <AdminButton variant="secondary" disabled={busy} onClick={refresh}><RefreshCw size={16} className="mr-2"/>Refresh</AdminButton>
    </div>
    <AdminSelect aria-label="Comment queue" value={group} onChange={e => {setGroup(e.target.value);setOffset(0)}}>
      <option value="reported">Reported</option>
      <option value="all">All comments</option>
      <option value="hidden">Hidden</option>
      <option value="banned">Blocked readers’ comments</option>
    </AdminSelect>
    <p className="text-sm text-[var(--text-secondary)]">Hiding a thread hides its replies. Blocking a reader stops new activity across Miyomi.</p>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading comments…</p>}
    {page && <>
      <p className="text-sm">Configured sign-ins · {page.providers.map(p => providers[p]).join(', ') || 'None'}</p>
      {!page.items.length && <p role="status">No comments in this queue.</p>}
      {page.items.map(item => <article key={item.id} className="space-y-3 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-4">
        <h2 className="font-semibold break-words">{item.app || item.extension} · {item.app ? 'App' : 'Extension'} · {item.topic}</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Reader {item.alias} · {new Date(item.created).toLocaleString()} · {item.reports} reports
          {item.hidden && ' · Hidden'}{item.banned && ' · Blocked'}
        </p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.body}</p>
        {canWrite && <div className="flex flex-wrap gap-2">
          {item.reports > 0 && <AdminButton variant="secondary" disabled={busy} onClick={() => moderate(item.id, 'dismiss')}>Dismiss reports</AdminButton>}
          <AdminButton variant="secondary" disabled={busy} onClick={() => moderate(item.id, item.hidden ? 'restore' : 'hide')}>
            {item.hidden ? 'Restore' : 'Hide'}
          </AdminButton>
          {page.canBan && <AdminButton variant={item.banned ? 'secondary' : 'destructive'} disabled={busy}
            onClick={() => moderate(item.id, item.banned ? 'unban' : 'ban')}>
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
