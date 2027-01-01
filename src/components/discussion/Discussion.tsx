import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, ChevronDown, Check, Pencil, ThumbsUp, Reply, Ellipsis } from 'lucide-react';
import Turnstile from 'react-turnstile';
import { discussionApi as api, providers, topics, type Listing, type DiscussionPage, type Post,
  type Provider, type Topic, type Change } from '@/services/api/discussion';
import { ApiError } from '@/services/api/http';
import { ProviderIcon } from './ProviderIcon';
import './discussion.css';

type Draft = { body: string; topic: Topic; parent?: string; edit?: string; to?: string };
const empty: Draft = { body: '', topic: 'General' };
const tabs = { '': 'All', Question: 'Questions', Tip: 'Tips', Issue: 'Issues', General: 'General' };
const nickname = (item: Post) => item.mine ? 'You' : 'Reader ' + item.alias;

// Only a pending sign-in needs a draft to survive full-page navigation.
function restore(key: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (saved?.until > Date.now() && typeof saved.body === 'string' && topics.includes(saved.topic))
      return { body: saved.body.slice(0, 600), topic: saved.topic, parent: saved.parent, to: saved.to, edit: saved.edit };
  } catch { /* Private browsing may disable tab storage. */ }
  return empty;
}

function usePage(target: Listing, query: string, revision: number) {
  const [page, setPage] = useState<DiscussionPage>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setLoading(true);
    api.page(target, JSON.parse(query)).then(
      result => { if (current) setPage(result); },
      () => { if (current) setFailed(true); },
    ).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [target.type, target.id, query, revision]);
  return { page, failed, loading };
}

function Avatar({ code }: { code: string }) {
  const n = parseInt(code[0], 16) || 0;
  return <svg className="dc-avatar" viewBox="0 0 40 40" aria-hidden>
    <circle cx="20" cy="20" r="20" fill={['#a7caff','#ffbf9b','#a6e3d6','#d2beff','#ffcfdf','#fddb8f'][n%6]} />
    <g transform={'rotate(' + (n%2 ? 8 : -7) + ' 20 20)'}>
      <path fill="#19233a" d={n%3 ? 'M6 22Q6 10 20 10T34 22Q34 33 20 33T6 22' : 'M6 22L8 7l8 6q4-1 8 0l8-6 2 15Q34 33 20 33T6 22'} />
      <path stroke="white" strokeWidth="2.3" strokeLinecap="round" fill="none"
        d={n%2 ? 'M12 22l2-2 2 2M24 22l2-2 2 2M18 25q2 3 4 0' : 'M14 20v3m12-3v3M18 25q2 3 4 0'} />
    </g>
  </svg>;
}
function Pager({ page, offset, move }: { page: DiscussionPage; offset: number; move: (n: number) => void }) {
  if (page.total <= page.size && !offset) return null;
  return <div className="dc-line">
    <button disabled={!offset} onClick={() => move(Math.max(0, offset - page.size))}>Previous</button>
    <small>Page {1 + offset / page.size}</small>
    <button disabled={offset + page.size >= page.total} onClick={() => move(offset + page.size)}>Next</button>
  </div>;
}

type Actions = {
  target: Listing; revision: number; busy: boolean; refresh: () => void;
  edit: (item: Post, reply: boolean) => void; change: (value: Change) => void;
};
function Replies({ actions, parent }: { actions: Actions; parent: string }) {
  const [offset, setOffset] = useState(0);
  const { page, failed, loading } = usePage(actions.target, JSON.stringify({ parent, offset: String(offset) }), actions.revision);
  if (failed) return <button onClick={actions.refresh}>Retry replies</button>;
  if (!page) return <p>Loading replies…</p>;
  if (!page.enabled) return <p>Replies are currently unavailable.</p>;
  return <div className="dc-thread" aria-busy={loading}>
    {page.items.map(item => <Comment key={item.id} item={item} actions={actions} nested canSolve={page.canSolve} />)}
    <Pager page={page} offset={offset} move={setOffset} />
  </div>;
}

function Comment({ item, actions, nested, canSolve }: {
  item: Post; actions: Actions; nested?: boolean; canSolve?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const deleted = item.topic === 'deleted';
  const change = (action: 'report' | 'delete' | 'helpful' | 'solution', value?: boolean) => {
    if (action === 'delete' && !window.confirm('Delete your comment? Other readers’ replies will stay.')) return;
    if (action === 'report' && !window.confirm('Send this comment to Miyomi moderators for review?')) return;
    setMenu(false);
    actions.change({ action, commentId: item.id, value });
  };
  const tag = item.solution ? 'Solution' : item.solved ? 'Solved' : item.topic;
  return <article className="dc-post">
    {!deleted && <Avatar code={item.alias} />}
    <div className="dc-content">
      {!deleted && <div className="dc-who">
        <b>{nickname(item)}</b>
        <time dateTime={item.created} title={new Date(item.created).toLocaleString()}>
          {new Date(item.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{item.edited && ' · edited'}
        </time>
        {!['General','Reply'].includes(tag) && <small className="dc-tag" data-solved={item.solution || item.solved}>
          {(item.solution || item.solved) && <Check size={13} />}{tag}
        </small>}
        <button aria-label={'More actions for ' + nickname(item)} aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={18}/></button>
      </div>}
      {menu && !deleted && <div className="dc-menu">
        {item.mine ? <>
          <button onClick={() => { setMenu(false); actions.edit(item, false); }}>Edit</button>
          <button disabled={actions.busy} onClick={() => change('delete')}>Delete</button>
        </> : <button disabled={item.reported || actions.busy} onClick={() => change('report')}>{item.reported ? 'Reported' : 'Report comment'}</button>}
      </div>}
      <p>{item.body}</p>
      <div className="dc-actions">
        {!deleted && <>
          <button disabled={actions.busy || item.mine} onClick={() => change('helpful', !item.liked)}
            aria-label={'Helpful, ' + item.helpful + ' votes'} aria-pressed={item.liked}>
            <ThumbsUp size={16}/><span>Helpful</span> {item.helpful}
          </button>
          {!nested && <button onClick={() => { setOpen(true); actions.edit(item, true); }}><Reply size={16}/>Reply</button>}
          {canSolve && !item.mine && <button disabled={actions.busy} onClick={() => change('solution', !item.solution)}>
            {item.solution ? 'Undo solution' : 'Mark solution'}
          </button>}
        </>}
        {!nested && item.replies > 0 && <button className="dc-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show'} {item.replies} {item.replies === 1 ? 'reply' : 'replies'}
        </button>}
      </div>
      {!nested && open && item.replies > 0 && <Replies actions={actions} parent={item.id}/>}
    </div>
  </article>;
}

export default function Discussion({ target }: { target: Listing }) {
  const key = 'miyomi:discussion:' + target.type + ':' + target.id;
  const [draft, setDraft] = useState<Draft>(() => restore(key));
  const [notice, setNotice] = useState(location.hash === '#discussion-error' ? 'Sign-in didn’t finish. Please try again.' : '');
  const [checkFailed, setCheckFailed] = useState(false);
  const [token, setToken] = useState('');
  const [challenge, setChallenge] = useState(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [topic, setTopic] = useState('');
  const [sort, setSort] = useState('help');
  const [offset, setOffset] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const { page, failed, loading } = usePage(target, JSON.stringify({ topic, sort, offset: String(offset) }), revision);
  const refresh = () => setRevision(n => n + 1);
  const viewer = page?.viewer;
  const writing = !!draft.body.trim();
  useEffect(() => {
    try { sessionStorage.removeItem(key); } catch { /* Optional */ }
  }, [key]);
  useEffect(() => { if (!writing || !viewer) setToken(''); }, [writing, viewer]);
  const focus = () => {
    input.current?.focus({ preventScroll: true });
    document.getElementById('discussion')?.scrollIntoView({ block: 'start' });
  };
  async function login(provider: Provider) {
    setBusy(true);
    try {
      const { url } = await api.login(provider, target);
      if (writing || draft.parent) sessionStorage.setItem(key, JSON.stringify({ ...draft, until: Date.now() + 600000 }));
      location.assign(url);
    } catch {
      setNotice('Couldn’t start sign-in. Try again or check your browser’s storage settings.');
      setBusy(false);
    }
  }
  async function change(value?: Change) {
    if (!value && writing && !window.confirm('Sign out and discard your draft?')) return;
    if (!viewer) { setNotice('Sign in to participate.'); focus(); return; }
    if (busy) return;
    setBusy(true);
    try {
      if (value) await api.change(target, value);
      else await api.logout();
      if (!value || value.action === 'edit' || value.action === 'create' ||
          value.action === 'delete' && (value.commentId === draft.edit || value.commentId === draft.parent)) setDraft(empty);
      if (value?.action === 'create' && !value.parent) { setOffset(0); setSort('new'); setTopic(''); }
      if (value?.action === 'delete' && offset > 0 && page?.items.length === 1) setOffset(0);
      setNotice(!value ? 'Signed out.' : value.action === 'report' ? 'Sent to the moderation team.' :
        value.action === 'edit' ? 'Edit pending review. Your comment is hidden until approved.' :
        value.action === 'create' ? (value.parent ? 'Reply' : 'Comment') + ' pending review. It will appear after approval.' : '');
      refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Couldn’t save. Try again.');
      if (error instanceof ApiError && [401,403,404].includes(error.status)) refresh();
    } finally {
      if (value?.action === 'create' || value?.action === 'edit') { setToken(''); setChallenge(n => n + 1); }
      setBusy(false);
    }
  }
  const actions: Actions = {
    busy, target, revision, change, refresh,
    edit(item, reply) {
      if (writing && !window.confirm('Discard your current draft?')) return;
      setDraft(reply ? { ...empty, parent: item.id, to: nickname(item) } : { ...empty, edit: item.id, body: item.body });
      setNotice('');
      focus();
    },
  };
  if (!page && !failed) return <p role="status">Loading discussion…</p>;
  if (page && !page.enabled) return <p>Discussion is currently unavailable.</p>;
  return <div className="dc">
    <div className="dc-line">
      <h2><MessageSquareText size={21}/> Discussion {page && <small>{page.total}</small>}</h2>
      <label className="dc-sort">
        <select aria-label="Sort discussions" value={sort} onChange={e => {setSort(e.target.value);setOffset(0)}}>
          <option value="help">Most helpful</option><option value="new">Newest</option>
        </select><ChevronDown size={16}/>
      </label>
    </div>
    {failed && <p role="alert">Couldn’t load discussion. <button onClick={refresh}>Retry</button></p>}
    {page && <>
      <div className="dc-box">
        {(draft.parent || draft.edit) && <div className="dc-line">
          <small>{draft.edit ? 'Editing your comment' : 'Replying to ' + draft.to}</small>
          <button onClick={() => setDraft(empty)}>Cancel</button>
        </div>}
        {viewer?.banned ? <p>This account cannot participate.</p> : <div className="dc-write">
          {viewer ? <Avatar code={viewer.alias}/> : <span><Pencil size={16}/></span>}
          <textarea aria-label="Your comment" rows={writing ? 3 : 1} maxLength={600} ref={input} disabled={busy}
            value={draft.body} placeholder={draft.parent ? 'Write a reply…' : 'Ask about ' + target.name + ' or share a tip…'}
            onChange={e => setDraft({ ...draft, body: e.target.value })}/>
        </div>}
        {viewer ? <div className="dc-line dc-account">
          <small><ProviderIcon name={viewer.provider}/> Reader {viewer.alias} · {providers[viewer.provider]}</small>
          <button disabled={busy} onClick={() => change()}>Sign out</button>
        </div> : <div className="dc-line dc-login">
          <small>Sign in to {draft.edit ? 'edit' : draft.parent ? 'reply' : 'post'}</small>
          <div>{page.providers.map(p => <button key={p} disabled={busy} onClick={() => login(p)}>
            <ProviderIcon name={p}/>{providers[p]}
          </button>)}</div>
        </div>}
        {writing && !viewer?.banned && <>
          <small>Comments and edits appear under your reader alias after approval.</small>
          <div className="dc-line dc-send">
            {!draft.edit && !draft.parent && <select aria-label="Topic" value={draft.topic}
              onChange={e => setDraft({ ...draft, topic: e.target.value as Topic })}>
              {topics.map(t => <option key={t}>{t}</option>)}
            </select>}
            <small>{draft.body.length}/600</small>
            {viewer && <button disabled={!token || busy} onClick={() => change({
              action: draft.edit ? 'edit' : 'create', commentId: draft.edit, parent: draft.parent,
              body: draft.body, topic: draft.topic, token,
            })}>{draft.edit ? 'Save' : draft.parent ? 'Reply' : 'Post comment'}</button>}
          </div>
          {viewer && <Turnstile key={challenge} action="discussion" size="compact" appearance="interaction-only"
            sitekey={import.meta.env.VITE_TURNSTILE_SITE_KEY} onVerify={t => { setCheckFailed(false); setToken(t); }}
            onExpire={() => setToken('')} onError={() => { setToken(''); setCheckFailed(true); }}/>}
          {viewer && checkFailed && <button onClick={() => { setCheckFailed(false); setChallenge(n => n + 1); }}>
            Spam check failed. Retry
          </button>}
        </>}
      </div>
      <div role="status" className="dc-notice">{notice}</div>
      <div className="dc-tabs" role="group" aria-label="Discussion topics">
        {Object.entries(tabs).map(([t, title]) => <button key={t} aria-pressed={t === topic}
          onClick={() => { setTopic(t); setOffset(0); if (!draft.body) setDraft({ ...draft, topic: t as Topic || 'General' }); }}>
          {title}
        </button>)}
      </div>
      <div aria-busy={loading}>
        {page.items.map(item => <Comment key={item.id} item={item} actions={actions}/>)}
        {!loading && !page.items.length && <p className="dc-empty">No comments here yet. Ask the first question.</p>}
        <Pager page={page} offset={offset} move={n => { setOffset(n); document.getElementById('discussion')?.scrollIntoView(); }}/>
      </div>
    </>}
  </div>;
}
