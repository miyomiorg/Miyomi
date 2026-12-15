import { Download, Star } from 'lucide-react';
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
  const score = count !== undefined && count > 0 && rating !== undefined ? rating.toFixed(1) : null;
  const label = score
    ? `${score} out of 5 from ${count} ${count === 1 ? 'rating' : 'ratings'}`
    : 'No ratings yet';

  // An unavailable summary must not be mistaken for a confirmed zero votes.
  const star = score || count === 0 ? (
    <span className={score ? 'listing-star is-rated' : 'listing-star'} title={label}>
      <Star size={suggestion ? 13 : 16} fill={score ? 'currentColor' : 'none'} aria-hidden />
      {score && <span aria-hidden>{score}</span>}
      <span className="sr-only">{label}</span>
    </span>
  ) : null;
  if (suggestion) return star;

  return (
    <div className={compact ? 'listing-stats is-compact' : 'listing-stats'}>
      {star}
      {downloads != null && downloads > 0 && (
        <span className="listing-downloads" title="Estimated downloads">
          <Download size={14} aria-hidden />
          <span className="sr-only">Estimated downloads </span>{compactCount.format(downloads)}
        </span>
      )}
    </div>
  );
}
