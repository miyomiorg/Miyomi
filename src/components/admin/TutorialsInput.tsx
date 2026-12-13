import { BookOpen, Link2, X, Youtube } from 'lucide-react';
import { getYouTubeThumbnail, parseYouTubeId } from '../../utils/youtube';
import { AdminInput, AdminSelect, AdminButton } from './AdminFormElements';

export interface TutorialEntry {
  title: string;
  url: string;
  type: string;
  description?: string;
  videoUrl?: string;
}

interface TutorialsInputProps {
  value: TutorialEntry[];
  onChange: (tutorials: TutorialEntry[]) => void;
  guidesData: { title: string; slug: string }[];
}

function VideoField({ url, title, onChange, onRemove }: {
  url: string;
  title: string;
  onChange: (value: string) => void;
  onRemove?: () => void;
}) {
  const id = parseYouTubeId(url);
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-[var(--text-primary)]">
        YouTube link
        <AdminInput className="mt-1.5" placeholder="https://youtu.be/…" value={url}
          onChange={e => onChange(e.target.value)} />
      </label>
      {id ? (
        <div className="flex items-center gap-1 overflow-hidden rounded-xl bg-[var(--bg-surface)] border border-[var(--divider)]">
          <img key={id} src={getYouTubeThumbnail(id)} alt="" className="w-1/3 max-w-36 aspect-video object-cover"
            onError={e => { e.currentTarget.hidden = true; }} />
          <div className="min-w-0 py-2 px-2 text-sm [overflow-wrap:anywhere]">
            <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <Youtube size={16} aria-hidden /> YouTube preview
            </span>
            <p className="font-semibold text-[var(--text-primary)]">{title.trim() || 'Video tutorial'}</p>
          </div>
        </div>
      ) : url.trim() && (
        <p role="status" className="text-xs text-[var(--text-secondary)]">
          {!onRemove && /^https?:\/\//i.test(url.trim()) ? 'This video will open as a link. Paste a YouTube video URL for inline playback.' : 'Paste a YouTube watch, share, Shorts, live or embed link.'}
        </p>
      )}
      {onRemove && <button type="button" className="text-xs min-h-9 text-[var(--text-secondary)] underline" onClick={onRemove}>
        Remove video
      </button>}
    </div>
  );
}

function TutorialRow({ item, guidesData, change, remove }: {
  item: TutorialEntry;
  guidesData: TutorialsInputProps['guidesData'];
  change: (patch: Partial<TutorialEntry>) => void;
  remove: () => void;
}) {
  const video = item.type === 'video';
  const guide = item.type === 'guide';
  return (
    <div className="space-y-3 rounded-xl p-4 [&_input]:!bg-[var(--bg-surface)] bg-[var(--bg-elev-1)] border border-[var(--divider)]">
      <div className="flex items-center gap-2">
        <AdminSelect aria-label="Tutorial type" value={item.type}
          onChange={e => {
            change({ type: e.target.value, title: '', url: '', videoUrl: undefined });
          }}>
          <option value="guide">Internal guide</option>
          <option value="external">Article link</option>
          <option value="video">YouTube video</option>
          {item.type === 'custom' && <option value="custom">Custom link</option>}
        </AdminSelect>
        <button type="button" className="shrink-0 p-2.5 text-[var(--text-secondary)] hover:text-red-500"
          aria-label="Remove tutorial" onClick={remove}><X size={18} /></button>
      </div>
      {guide ? (
        <AdminSelect aria-label="Select a guide" value={item.url} onChange={e => {
          const found = guidesData.find(g => '/guides/' + g.slug === e.target.value);
          if (found) change({ title: found.title, url: e.target.value });
        }}>
          <option value="" disabled>Select a guide…</option>
          {item.url && !guidesData.some(g => '/guides/' + g.slug === item.url) &&
            <option value={item.url}>{item.title}</option>}
          {guidesData.map(g => <option key={g.slug} value={'/guides/' + g.slug}>{g.title}</option>)}
        </AdminSelect>
      ) : (
        <>
          <AdminInput aria-label="Tutorial title" placeholder={video ? 'Video title (optional)' : 'Article title'}
            value={item.title || ''} onChange={e => change({ title: e.target.value })} />
          {video ? <VideoField url={item.url || ''} title={item.title || ''} onChange={url => change({ url })} />
            : <AdminInput aria-label="Article link" placeholder="https://…" value={item.url || ''}
                onChange={e => change({ url: e.target.value })} />}
        </>
      )}
      <AdminInput aria-label="Tutorial description" placeholder="Short description (optional)"
        value={item.description || ''} onChange={e => change({ description: e.target.value })} />
      {!video && (item.videoUrl != null ? (
        <VideoField url={item.videoUrl || ''} title={item.title || ''}
          onChange={videoUrl => change({ videoUrl })}
          onRemove={() => change({ videoUrl: undefined })} />
      ) : (
        <button type="button" className="flex min-h-10 items-center gap-2 py-1 text-sm font-medium text-[var(--text-primary)]"
          onClick={() => change({ videoUrl: '' })}><Youtube size={17} aria-hidden /> Attach a YouTube video</button>
      ))}
    </div>
  );
}

export function TutorialsInput({ value, onChange, guidesData }: TutorialsInputProps) {
  const entries = Array.isArray(value) ? value : [];
  function add(type: string) {
    onChange([...entries, { title: '', url: '', type }]);
  }
  return (
    <div className="space-y-3">
      {entries.map((item, i) => (
        <TutorialRow key={i} item={item} guidesData={guidesData}
          change={patch => onChange(entries.map((entry, index) => index === i ? { ...entry, ...patch } : entry))}
          remove={() => onChange(entries.filter((_, index) => index !== i))} />
      ))}
      <div className="flex flex-wrap gap-2">
        <AdminButton type="button" variant="secondary" onClick={() => add('guide')}><BookOpen size={16} /> Add guide</AdminButton>
        <AdminButton type="button" variant="secondary" onClick={() => add('external')}><Link2 size={16} /> Add article</AdminButton>
        <AdminButton type="button" variant="secondary" onClick={() => add('video')}><Youtube className="text-red-500" size={18} /> Add YouTube video</AdminButton>
      </div>
    </div>
  );
}
