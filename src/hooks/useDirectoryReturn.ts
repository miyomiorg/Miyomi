import { useLayoutEffect, useRef } from 'react';
import { useNavigationType } from 'react-router-dom';

type Section = 'software' | 'extensions';
type ReturnPoint = { section: Section; ref: string; y: number; offset?: number };

function findCard(section: Section, ref: string) {
  const href = '/' + section + '/' + ref;
  return Array.from(document.querySelectorAll<HTMLAnchorElement>('main .list-item-cv a'))
    .find(a => a.getAttribute('href') === href)?.closest<HTMLElement>('.list-item-cv');
}

// Ignore hover and press transforms when measuring the card's layout box.
function offset(card: HTMLElement) {
  let top = 0;
  for (let el: HTMLElement | null = card; el; el = el.offsetParent as HTMLElement | null) {
    top += el.offsetTop;
  }
  return top - window.scrollY;
}

export function rememberCard(section: Section, ref: string) {
  const card = findCard(section, ref);
  const point: ReturnPoint = { section, ref, y: window.scrollY, offset: card ? offset(card) : undefined };
  // Bind the return point to this history entry, including its filters.
  window.history.replaceState({ ...window.history.state, directoryReturn: point }, '');
  window.history.scrollRestoration = 'manual';
}

export function useDirectoryReturn(section: Section, ready: boolean) {
  const action = useNavigationType();
  const point = useRef<ReturnPoint | undefined>(
    action === 'POP' ? window.history.state?.directoryReturn : undefined,
  ).current;
  const restored = useRef(false);

  useLayoutEffect(() => {
    if (!ready || restored.current || point?.section !== section) return;
    restored.current = true;
    const card = findCard(section, point.ref);
    if (card?.parentElement && point.offset !== undefined) {
      // Measure the target neighborhood before scrolling. Otherwise the browser
      // replaces its content-visibility estimates after the first paint.
      const cards = Array.from(card.parentElement.children) as HTMLElement[];
      const index = cards.indexOf(card);
      const radius = Math.ceil(window.innerHeight / 40);
      const nearby = cards.slice(Math.max(0, index - radius), index + radius + 1);
      for (const item of nearby) item.style.contentVisibility = 'visible';
      window.scrollBy({ top: offset(card) - point.offset, behavior: 'instant' });
      requestAnimationFrame(() => {
        for (const item of nearby) item.style.removeProperty('content-visibility');
      });
    } else {
      window.scrollTo({ top: point.y, behavior: 'instant' });
    }
  }, [section, ready, point]);

  return point?.section === section ? point.ref : null;
}
