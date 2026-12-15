import { ChevronRight, Star } from 'lucide-react';
import type { ExtensionData } from '../types/data';
import './ExtensionScore.css';

const compactCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function ExtensionScore({ extension, compact = false }: {
  extension: Pick<ExtensionData, 'rating' | 'ratingCount'>;
  compact?: boolean;
}) {
  const { rating, ratingCount: count } = extension;
  const rated = count !== undefined && count > 0 && rating !== undefined;
  const label = count === 1 ? 'rating' : 'ratings';

  return (
    <div className={compact ? 'ext-score ext-score-inline' : 'ext-score'}>
      {rated ? (
        <>
          <span className="sr-only">{rating.toFixed(1)} out of 5 from {count} {label}</span>
          <span className="ext-score-value" aria-hidden>
            <Star size={15} fill="currentColor" />
            {rating.toFixed(1)}
          </span>
          <span data-large-count={count >= 10 || undefined} aria-hidden>
            <span className="ext-short">({compactCount.format(count)})</span>
            <span className="ext-long">{compactCount.format(count)} {label}</span>
          </span>
        </>
      ) : count === 0 ? (
        <span className="ext-score-empty"><Star size={15} aria-hidden />Unrated</span>
      ) : <span>Details</span>}
      {!compact && <ChevronRight size={17} aria-hidden />}
    </div>
  );
}
