import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Expand } from 'lucide-react';
import { screenUrl, type Screenshot } from '../utils/appScreenshots';
import './AppScreenshots.css';

const ScreenshotViewer = lazy(() => import('./ScreenshotViewer'));

export function AppScreenshots({ name, images }: { name: string; images: Screenshot[] }) {
  const strip = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [broken, setBroken] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const items = images.filter(item => !broken.includes(item.id));
  const index = items.findIndex(item => item.id === selected);

  useEffect(() => {
    if (!strip.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setVisible(true);
      }
    });
    observer.observe(strip.current);
    return () => observer.disconnect();
  }, []);

  if (!items.length) return null;
  return (
    <section ref={strip} className="app-shots" aria-label={name + ' screenshots'}>
      {items.map(({ id, alt }, i) => (
        <button type="button" key={id} aria-haspopup="dialog" onClick={() => setSelected(id)}
          aria-label={'Enlarge ' + (alt || name + ' screenshot') + ', ' + (i + 1) + ' of ' + items.length}>
          <img src={visible ? screenUrl(id, true) : undefined} alt={alt || ''} decoding="async"
            fetchPriority="low" onError={() => setBroken(prev => [...prev, id])} />
          {i === 0 && <Expand aria-hidden size={24} />}
        </button>
      ))}
      {index >= 0 && <Suspense fallback={<span className="sr-only" role="status">Opening screenshot…</span>}>
        <ScreenshotViewer name={name} images={items.map(item => ({ src: screenUrl(item.id), alt: item.alt }))}
          index={index} onSelect={i => setSelected(items[i].id)} onClose={() => setSelected(undefined)} />
      </Suspense>}
    </section>
  );
}
