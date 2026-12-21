import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Search } from 'lucide-react';
import { type Candidate, candidateImage, findScreens } from '@/services/api/screenshotDiscovery';
import { type DraftScreen, prepareScreenshot } from '@/lib/prepareScreenshot';
import { maxScreens } from '@/utils/appScreenshots';
import ScreenshotViewer from '../ScreenshotViewer';
import './AppScreenEditor.css';

type Props = {
  name: string; repo: string; site: string;
  items: DraftScreen[]; disabled: boolean;
  suggestions?: Candidate[];
  onChange: (items: DraftScreen[]) => void;
  onBusy: (busy: boolean) => void;
};

type Pick = { url: string; blob: Blob };

function Suggestion({ candidate, choose, order, full, selected }: {
  candidate: Candidate; choose: (image: Blob) => void;
  order: number; full: boolean; selected?: Blob;
}) {
  // Only reuse a previous selection on remount when paging back.
  const cached = useRef(selected);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>();
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let url: string | undefined;
    let mounted = true;
    const source = cached.current ? Promise.resolve(cached.current) : candidateImage(candidate, ctrl.signal);
    source.then(blob => {
      if (!mounted) return;
      url = URL.createObjectURL(blob);
      setImage({ blob, url });
    }).catch(() => { if (mounted) setImage(null); }).finally(() => clearTimeout(timer));
    return () => {
      mounted = false;
      ctrl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [candidate]);
  return (
    <button type="button" aria-pressed={order > 0} disabled={!image || (full && !order)}
      onClick={() => image && choose(image.blob)}>
      {order > 0 && <b aria-hidden="true">{order}</b>}
      {image ? <img src={image.url} alt="" onError={() => setImage(null)} /> : image === null ? 'Unavailable' : 'Loading…'}
      <span>{candidate.source}<small>{candidate.url.startsWith('/api/admin/app-screens/preview/')
        ? 'Image ' + (Number(candidate.url.split('/').pop()) + 1)
        : candidate.url.split('/').pop()?.split('?')[0]}</small></span>
    </button>
  );
}

export function AppScreenEditor({ name, repo, site, items, disabled, onChange, onBusy, suggestions }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [edit, setEdit] = useState<number>();
  const [view, setView] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Candidate[]>([]);
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<Pick[]>([]);
  const discovery = useRef<AbortController>();
  const [message, setMessage] = useState('');
  const current = useRef<AbortController>();
  const urls = useRef(new Set<string>());
  const slot = edit ?? items.length;
  const remaining = edit === undefined ? maxScreens - items.length : 1;

  // Draft images never leave this browser until Save App.
  useEffect(() => {
    for (const url of urls.current) {
      if (!items.some(item => item.thumb === url || item.full === url)) {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }
    }
  }, [items]);
  useEffect(() => () => {
    current.current?.abort();
    urls.current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    setChoices(suggestions ?? []);
    setOffset(0);
    setPicked([]);
    setMessage('');
    return () => {
      discovery.current?.abort();
      discovery.current = undefined;
    };
  }, [repo, site, suggestions]);

  function select(i?: number) {
    setEdit(i);
    setPicked([]);
    setChoices([]);
    setMessage('');
  }

  async function work(label: string, run: (ctrl: AbortController) => Promise<void>) {
    const ctrl = new AbortController();
    current.current = ctrl;
    onBusy(true);
    setBusy(true);
    setMessage(label);
    try {
      await run(ctrl);
    } catch (error) {
      if (!ctrl.signal.aborted) setMessage(error instanceof Error ? error.message : 'Please try another image.');
    } finally {
      if (!ctrl.signal.aborted) { onBusy(false); setBusy(false); }
    }
  }

  function discover() {
    setChoices([]);
    setOffset(0);
    setPicked([]);
    void work('Looking for screenshots…', async ctrl => {
      const search = new AbortController();
      discovery.current = search;
      const timer = setTimeout(() => search.abort(), 10000);
      try {
        const found = await findScreens(repo, site, search.signal);
        if (ctrl.signal.aborted || discovery.current !== search) return;
        setChoices(found);
        setMessage(found.length ? 'Only select images you have permission to publish.' :
          'No accessible screenshots found. Check the links or upload your own image.');
      } finally {
        clearTimeout(timer);
        discovery.current = undefined;
      }
    });
  }

  function add(blobs: Blob[]) {
    if (!blobs.length) return;
    if (blobs.length > remaining) {
      setMessage('Choose up to ' + remaining + (remaining === 1 ? ' image.' : ' images.'));
      return;
    }
    void work('Preparing WebP images…', async ctrl => {
      // Decode one image at a time on phones. Commit the batch only if all succeed.
      const batch: DraftScreen[] = [];
      try {
        for (const blob of blobs) {
          batch.push(await prepareScreenshot(blob));
          if (ctrl.signal.aborted) return;
        }
      } finally {
        if (ctrl.signal.aborted || batch.length < blobs.length) {
          for (const row of batch) {
            URL.revokeObjectURL(row.thumb);
            URL.revokeObjectURL(row.full);
          }
        }
      }
      for (const row of batch) {
        urls.current.add(row.thumb);
        urls.current.add(row.full);
      }
      const rows = [...items];
      rows.splice(slot, edit === undefined ? 0 : 1, ...batch);
      onChange(rows);
      select();
      setMessage(suggestions ? 'Ready for your approval.' : 'Ready. Save App to keep your changes.');
    });
  }

  function move(delta: number) {
    const rows = [...items];
    const to = slot + delta;
    [rows[slot], rows[to]] = [rows[to], rows[slot]];
    onChange(rows);
    select(to);
  }

  return (
    <fieldset className="screen-editor" disabled={disabled || busy} aria-label="App screenshots">
      <div className="flex justify-between items-center gap-2">
        <h3 className="text-lg font-semibold">Screenshots</h3>
        <span>{items.length} / {maxScreens}</span>
      </div>
      <p>{suggestions ? 'Choose up to three images you have permission to publish. Only approval uploads them to the public CDN.' :
        'Choose up to three images. Save App uploads them to the public CDN and updates the gallery.'}</p>
      {!!items.length && <div className="screen-slots">
        {items.map((item, i) => (
          <div key={item.thumb}>
            <button type="button" aria-label={'Preview screenshot ' + (i + 1)} onClick={() => setView(i)}>
              <img alt={item.alt || ''} src={item.thumb} />
            </button>
            <button type="button" aria-expanded={edit === i} aria-label={'Edit screenshot ' + (i + 1)}
              onClick={() => select(i === edit ? undefined : i)}>{edit === i ? 'Done' : 'Edit'}</button>
          </div>
        ))}
      </div>}
      {edit !== undefined && items[edit] && <>
        <label>Image {edit + 1} description for screen readers
          <input value={items[edit].alt || ''} maxLength={140} placeholder="e.g. Library with saved manga"
            onChange={e => onChange(items.map((item, i) => i === edit ? { ...item, alt: e.target.value } : item))} />
        </label>
        <div className="screen-actions">
          <button type="button" onClick={() => move(-1)} disabled={!edit} aria-label="Move left"><ArrowLeft size={18} /></button>
          <button type="button" onClick={() => move(1)} disabled={edit === items.length - 1} aria-label="Move right"><ArrowRight size={18} /></button>
          <button type="button" onClick={() => { onChange(items.filter((_, i) => i !== edit)); select(); }}>Remove</button>
        </div>
      </>}
      {suggestions && choices.length ? null : slot < maxScreens ? <>
        <div className="screen-actions">
          <button type="button" onClick={discover} disabled={!!choices.length || (!repo && !site)}>
            <Search size={17} /> {edit === undefined ? 'Find screenshots' : 'Find replacement'}
          </button>
          <button type="button" onClick={() => file.current?.click()}>
            <ImagePlus size={17} /> {edit === undefined ? 'Upload images' : 'Replace image'}
          </button>
        </div>
        <input ref={file} hidden type="file" multiple={remaining > 1} accept="image/jpeg,image/png,image/webp" onChange={e => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          add(files);
        }} />
        <p>Search the linked GitHub repository and website, or upload PNG, JPG or WebP up to 8 MB.</p>
      </> : <p>Select Edit to replace, reorder or remove a screenshot.</p>}
      <p role="status">{message}</p>
      {!!choices.length && <>
        <div className="screen-options">
          {choices.slice(offset, offset + 3).map(choice => {
            const index = picked.findIndex(item => item.url === choice.url);
            return <Suggestion key={choice.url} candidate={choice} order={index + 1}
              full={picked.length >= remaining} selected={picked[index]?.blob}
              choose={blob => {
                if (remaining === 1) { add([blob]); return; }
                setPicked(index >= 0
                  ? picked.filter(item => item.url !== choice.url)
                  : [...picked, { url: choice.url, blob }]);
              }} />;
          })}
        </div>
        {remaining > 1 && <button className="screen-confirm" type="button" disabled={!picked.length}
          onClick={() => add(picked.map(item => item.blob))}>
          {picked.length ? 'Add ' + picked.length + (picked.length === 1 ? ' screenshot' : ' screenshots') : 'Select up to ' + remaining}
        </button>}
        <div className="screen-actions">
          {offset > 0 && <button type="button" onClick={() => setOffset(offset - 3)}>Previous images</button>}
          {offset + 3 < choices.length && <button type="button" onClick={() => setOffset(offset + 3)}>More images</button>}
          <button type="button" onClick={() => select(edit)}>Close results</button>
        </div>
      </>}
      {view !== undefined && items[view] && <ScreenshotViewer name={name || 'App'} index={view}
        images={items.map(item => ({ src: item.full, alt: item.alt }))} onSelect={setView} onClose={() => setView(undefined)} />}
    </fieldset>
  );
}
