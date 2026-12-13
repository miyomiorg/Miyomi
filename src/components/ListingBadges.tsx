import { PlatformBadge } from './PlatformBadge';
import { TagBadge } from './TagBadge';
import { canonicalPlatform } from '../utils/platformIcons';
import type { ReactNode } from 'react';

export function ListingBadges({ tags, platforms = [], children }: {
  tags: readonly string[];
  platforms?: readonly string[];
  children?: ReactNode;
}) {
  const unique = (list: readonly string[]) => Array.from(new Set(list.filter(Boolean)));
  const icons = unique(platforms.map(canonicalPlatform));
  if (!tags.length && !icons.length && !children) return null;
  return (
    <div className="v5-tags">
      {unique(tags).map(tag => <TagBadge key={tag} tag={tag} forceFull />)}
      {!!icons.length && <div className="v5-platforms">
        {icons.map(platform => <PlatformBadge key={platform} platform={platform} />)}
      </div>}
      {children}
    </div>
  );
}
