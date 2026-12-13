import { useState } from 'react';
import { Tags } from 'lucide-react';
import { canonicalPlatform } from '../utils/platformIcons';
import './ListingTags.css';

export interface TagProps {
  tags?: readonly string[];
  types?: readonly string[];
  platforms?: readonly string[];
  status?: string;
}

const key = (value: string) => canonicalPlatform(value.trim()).toLowerCase();

const featured = new Set(['free', 'paid', 'open source', 'ad-free', 'nsfw', 'sfw', 'official', 'fan source', 'reader', 'tracker', 'downloader']);

export function visibleTags({ tags, types, platforms, status }: TagProps) {
  const seen = new Set([...(types ?? []), ...(platforms ?? []), status ?? '']
    .filter(value => typeof value === 'string').map(key));
  const result: string[] = [];
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (typeof tag !== 'string' || !tag.trim() || seen.has(key(tag))) continue;
    seen.add(key(tag));
    result.push(tag.trim());
  }
  // Surface familiar labels before imported repository topics, keeping their saved order.
  return result.sort((a, b) => Number(featured.has(key(b))) - Number(featured.has(key(a))));
}

export function ListingTags({ labels }: { labels: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const limit = labels.length > 4 ? 3 : labels.length;
  if (!labels.length) return null;
  return (
    <div className="listing-tags" role="group" aria-label="Tags">
      <Tags size={16} aria-hidden />
      {(expanded ? labels : labels.slice(0, limit)).map(label => <span key={label}>{label}</span>)}
      {labels.length > 4 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : '+' + (labels.length - limit) + ' more'}
        </button>
      )}
    </div>
  );
}

export function TagPreview(props: TagProps) {
  const labels = visibleTags(props);
  if (!props.tags?.length) return null;
  return <div className="mt-3">
    <p className="text-xs text-[var(--text-secondary)]">
      {labels.length ? 'Public preview' : 'Already shown on the listing'}
    </p>
    <ListingTags labels={labels} />
  </div>;
}
