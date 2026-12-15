import { ChevronRight, Download, Star } from 'lucide-react';
import './ListingScore.css';

const compactCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

interface ScoreProps {
  rating?: number;
  ratingCount?: number;
  compact?: boolean;
  downloads?: number;
  suggestion?: boolean;
}

export function ListingScore({ rating, ratingCount: count, compact, downloads, suggestion }: ScoreProps) {
  const rated = count !== undefined && count > 0 && rating !== undefined;
  const label = count === 1 ? 'rating' : 'ratings';

  if (suggestion) {
    if (count === undefined) return null;
    return (
      <span className="score-suggestion">
        <Star size={13} aria-hidden fill={rated ? 'currentColor' : 'none'} />
        {rated ? <>{rating.toFixed(1)} <span>({compactCount.format(count)})</span></> : 'Unrated'}
      </span>
    );
  }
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
      {downloads != null && downloads > 0 ? (
        <span className="score-downloads" title="Estimated downloads">
          <Download size={14} aria-hidden />
          <span className="sr-only">Estimated downloads </span>{compactCount.format(downloads)}
        </span>
      ) : !compact && <ChevronRight size={17} aria-hidden />}
    </div>
  );
}
