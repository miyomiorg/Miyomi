import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { MessageSquareText, ChevronDown } from 'lucide-react';
import type { Listing } from '@/services/api/discussion';

// A failed optional chunk must not take the whole listing down.
const Discussion = lazy(() => import('./Discussion').catch(() => ({
  default: () => <p role="status">Discussion couldn’t load. Refresh the page to try again.</p>,
})));

export function DiscussionLink() {
  return <a href="#discussion" className="flex items-center gap-2 text-sm font-semibold text-[var(--brand-strong)] min-h-11 px-4 mb-3 hover:underline"
    onClick={event => {
      const section = document.getElementById('discussion');
      if (!section) return;
      event.preventDefault();
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    }}>
    <MessageSquareText size={17} aria-hidden /> Discussion <ChevronDown size={17} aria-hidden />
  </a>;
}

function LazyThread({ target }: { target: Listing }) {
  const node = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!node.current || ready) return;
    if (['#discussion', '#discussion-error'].includes(location.hash)) {
      const frame = requestAnimationFrame(() => {
        setReady(true);
        node.current?.scrollIntoView({ block: 'start' });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!('IntersectionObserver' in window)) return;
    const element = node.current;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setReady(true);
    }, { rootMargin: '160px' });
    // Even a short listing shouldn't compete with the first render.
    const watch = () => observer.observe(element);
    if (window.scrollY > 0) watch();
    else window.addEventListener('scroll', watch, { once: true, passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', watch);
    };
  }, [ready]);
  const pending = <p role="status" className="text-[var(--text-secondary)]">Loading discussion…</p>;
  return <section id="discussion" aria-label={'Discussion for ' + target.name} tabIndex={-1} ref={node}
    onFocus={() => setReady(true)} className="mt-6 mb-4 min-h-48 scroll-mt-20">
    {ready ? <Suspense fallback={pending}><Discussion target={target} /></Suspense> :
      <button className="min-h-11 text-[var(--brand-strong)]" onClick={() => setReady(true)}>Show discussion</button>}
  </section>;
}

export function ListingDiscussion(target: Listing) {
  return <LazyThread key={target.type + target.id} target={target} />;
}
