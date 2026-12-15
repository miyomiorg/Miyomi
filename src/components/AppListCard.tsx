import React from 'react';
import { TagBadge } from './TagBadge';
import { AppLogo } from './AppLogo';
import { PlatformBadge } from './PlatformBadge';
import { ListingScore } from './ListingScore';
import { useAccentColor } from '../hooks/useAccentColor';
import { MatchedTagChips } from './MatchedTagChips';
import { CardLink } from './CardLink';

interface AppListCardProps {
  name: string;
  description: string;
  tags: Array<'Manga' | 'Anime' | 'Light Novel' | 'Multi'>;
  platforms: Array<'Windows' | 'Mac' | 'Android' | 'iOS' | 'Linux' | 'Web'>;
  accentColor?: string;
  logoUrl?: string;
  rating?: number;
  downloads?: number;
  ratingCount?: number;
  isHighlighted?: boolean;
  matchedTags?: string[];
  /** Detail page URL (real link: crawlable, middle-click opens a new tab). */
  href?: string;
  onClick?: () => void;
}

export const AppListCard = React.memo(function AppListCard({
  name,
  description,
  tags,
  platforms,
  accentColor,
  logoUrl,
  rating,
  downloads,
  ratingCount,
  isHighlighted,
  matchedTags,
  href,
  onClick,
}: AppListCardProps) {
  const displayedTags = tags.slice(0, 2);
  const displayedPlatforms = platforms.slice(0, 3);
  const extraPlatforms = platforms.length - displayedPlatforms.length;
  const showPlatformDivider = displayedTags.length > 0 && platforms.length > 0;
  const colorToUse = useAccentColor({ logoUrl, preferredColor: accentColor });

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  return (
    <div
      onClick={href ? undefined : onClick}
      className={`list-item-cv relative flex items-center gap-3 p-3 bg-[var(--bg-surface)] border border-[var(--divider)] border-l-4 rounded-xl hover:shadow-lg hover:border-[var(--brand)] [@media(hover:hover)]:hover:scale-[1.01] active:scale-[0.99] transition-[transform,box-shadow,border-color] duration-200 w-full text-left group cursor-pointer focus-within:ring-2 focus-within:ring-[var(--brand)] ${isHighlighted
        ? 'ring-2 ring-[var(--brand)] shadow-[0_8px_30px_rgba(0,0,0,0.12),0_0_0_4px_rgba(var(--brand-rgb),0.2)]'
        : 'shadow-[0_4px_12px_0_rgba(0,0,0,0.05)]'
        }`}
      style={{ borderLeftColor: colorToUse }}
    >
      {/* App Icon - Fixed size, full height */}
      <div className="flex-shrink-0 group-hover:scale-105 transition-transform">
        <AppLogo
          name={name}
          logoUrl={logoUrl}
          iconColor={colorToUse}
          className="w-12 h-12"
          roundedClass="rounded-xl"
          textClassName="text-base"
        />
      </div>

      {/* Listing content */}
      <div className="flex-1 min-w-0">
        <h3 className="font-['Inter',sans-serif] text-[var(--text-primary)] truncate mb-1" style={{ fontWeight: 600, fontSize: '15px' }}>
          {href ? <CardLink href={href} onNavigate={onClick}>{name}</CardLink> : name}
        </h3>
        <div className="flex flex-wrap items-center gap-1.5 mb-1">
          {displayedTags.map((tag, index) => (
            <React.Fragment key={index}>
              <TagBadge tag={tag} mobile={isMobile} />
            </React.Fragment>
          ))}
          {showPlatformDivider && <span className="h-4 w-px bg-[var(--divider)]" aria-hidden="true"></span>}
          {platforms.length > 0 && (
            <>
              {displayedPlatforms.map((platform, index) => (
                <React.Fragment key={`${platform}-${index}`}>
                  <PlatformBadge platform={platform} small />
                </React.Fragment>
              ))}
              {extraPlatforms > 0 && (
                <span className="text-[10px] text-[var(--text-secondary)] font-['Inter',sans-serif]" style={{ fontWeight: 500 }}>
                  +{extraPlatforms}
                </span>
              )}
            </>
          )}
        </div>
        <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] text-xs line-clamp-1">
          {description}
        </p>
        <MatchedTagChips tags={matchedTags} className="mt-1" />
      </div>

      <ListingScore rating={rating} ratingCount={ratingCount} downloads={downloads} compact />
    </div>
  );
});
