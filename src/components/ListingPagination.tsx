import { useEffect, useState } from 'react';
import type { CarouselApi } from './ui/carousel';

export function ListingPagination({ api }: { api: CarouselApi }) {
  const [current, setCurrent] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!api) return;
    const sync = () => {
      setCurrent(api.selectedScrollSnap());
      setCount(api.scrollSnapList().length);
    };
    sync();
    api.on('select', sync).on('reInit', sync);
    return () => { api.off('select', sync).off('reInit', sync); };
  }, [api]);

  if (!api || count < 2) return null;
  // Keep a single row of touch targets even for very large compatibility groups.
  const start = Math.max(0, Math.min(current - 4, count - 9));
  return (
    <div className="flex justify-center mt-3">
      {Array.from({ length: Math.min(9, count) }, (_, offset) => {
        const index = start + offset;
        return (
          <button key={index} type="button" className="grid size-7 place-items-center"
            aria-label={`Go to slide ${index + 1}`} aria-current={current === index ? 'true' : undefined}
            onClick={() => api.scrollTo(index)}>
            <span className={current === index
              ? 'h-2 w-4 rounded-full bg-[var(--brand)]'
              : 'size-2 rounded-full bg-[var(--divider)]'} />
          </button>
        );
      })}
    </div>
  );
}
