import { Plus, Search, Sparkles, Youtube } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '../components/Button';
import React, { useState, useEffect, useRef } from 'react';
import { useDataCache } from '../hooks/useDataCache';
import { countsApi } from '@/services/api';
import { useFeedbackState } from '../hooks/useFeedbackState';
import { m as motion } from 'motion/react';
import { useSeasonalAsset } from '../hooks/useSeasonalAsset';
import { DiscordIcon } from '../components/DiscordIcon';
import { TelegramIcon } from '../components/TelegramIcon';
import { useGlobalSearch } from '../hooks/useGlobalSearch';

interface HomePageProps {
  onNavigate?: (path: string) => void;
}

// React 18 only forwards the lowercase attribute (camelCase `fetchPriority` is React 19+).
const HIGH_FETCH_PRIORITY = { fetchpriority: 'high' } as Record<string, string>;

export function HomePage({ onNavigate }: HomePageProps) {
  // Three numbers from one tiny endpoint instead of downloading every app,
  // extension and guide (~300 KB of JSON) on the landing page.
  const { data: counts } = useDataCache('home_counts', () => countsApi.get(), { ttl: 5 * 60_000 });
  const { isFeedbackOpen, handleToggle, handleClose } = useFeedbackState();
  const appsCount = counts?.apps ?? 0;
  const extensionsCount = counts?.extensions ?? 0;
  const guidesCount = counts?.guides ?? 0;

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchResults = useGlobalSearch(searchQuery);
  const searchRef = useRef<HTMLDivElement>(null);

  // Close search suggestions dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      onNavigate?.(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleSuggestionClick = (result: any) => {
    setIsSearchFocused(false);
    setSearchQuery('');
    if (result.type === 'app') {
      onNavigate?.(`/software/${result.slug || result.id}`);
    } else if (result.type === 'extension') {
      onNavigate?.(`/extensions/${result.slug || result.id}`);
    } else if (result.type === 'guide') {
      onNavigate?.(`/guides/${result.slug}`);
    } else if (result.type === 'blog') {
      onNavigate?.(`/blog/${result.slug || result.id}`);
    }
  };

  const avatarImage = useSeasonalAsset('homeAvatar', '/polic.webp');

  const socialLinks = [
    { icon: <DiscordIcon className="w-5 h-5" />, label: 'Discord', link: 'https://discord.gg/hfYtH9hrRm', color: '#5865F2', showDesktop: true, showMobile: true },
    { icon: <TelegramIcon className="w-5 h-5" />, label: 'Telegram', link: 'https://t.me/iitachiyomi', color: '#1877F2', showDesktop: true, showMobile: true },
    { icon: <Youtube className="w-5 h-5" />, label: 'YouTube', link: 'https://www.youtube.com/@iitachiyomi', color: '#FF0000', showDesktop: true, showMobile: true },
  ];

  const categories = [
    { path: '/software', title: 'Software', description: 'for your Mobile and desktop', count: appsCount },
    { path: '/extensions', title: 'Extensions', description: 'that are compatible with your favorite apps', count: extensionsCount },
    { path: '/guides', title: 'Guides', description: 'to setup and configure your favorite apps', count: guidesCount },
  ];

  const directoryLinks = categories.map(({ path, title, description, count }) => (
    <RouterLink
      key={path}
      to={path}
      className="flex items-center gap-3 rounded-lg py-2 text-[var(--text-primary)] hover:text-[var(--brand)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] md:rounded-2xl md:border md:border-[var(--divider)] md:p-4 md:hover:border-[var(--brand)]"
    >
      <div className="flex-1 min-w-0">
        <h3 className="font-bold text-sm mb-0.5">
          {title === 'Guides' && <span className="md:hidden">Helpful </span>}{title}
        </h3>
        <p className="text-xs text-[var(--text-secondary)] leading-snug">{description}</p>
      </div>
      {count > 0 && <span className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">{count}+</span>}
      <span aria-hidden="true">&rarr;</span>
    </RouterLink>
  ));

  return (
    <div className="max-w-7xl mx-auto pt-10 relative">
      {/* Hero Section */}
      <div className="grid lg:grid-cols-2 gap-8 lg:gap-16 items-center pb-2 relative z-20">
        {/* Mobile Avatar */}
        <div className="lg:hidden flex items-center justify-center mb-4">
          <div className="relative w-48 h-48">
            <div className="animate-float">
              <div className="relative">
                <img
                  src={avatarImage}
                  alt="Miyomi Mascot"
                  height={180}
                  width={180}
                  className="relative z-10 object-contain"
                  {...HIGH_FETCH_PRIORITY}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Left Content */}
        <div className="relative z-10 text-center lg:text-left">
          <div className="flex items-center justify-center lg:justify-start gap-3 mb-4">
            <h1
              className="text-[var(--brand)] font-['Poppins',sans-serif] relative inline-block"
              style={{ fontSize: 'clamp(32px, 8vw, 56px)', lineHeight: '1.1', fontWeight: 800, letterSpacing: '-0.02em' }}
            >
              Miyomi
            </h1>
          </div>

          <p
            className="text-[var(--text-primary)] font-['Inter',sans-serif] mb-4 lg:mb-8 leading-relaxed"
            style={{ fontSize: 'clamp(16px, 2vw, 18px)', lineHeight: '1.6' }}
          >
            Find <span className="text-[var(--brand)]" style={{ fontWeight: 600 }}>apps, extensions, and setup guides</span> for manga, manhwa, anime, and light novels.
          </p>

          {/* Autocomplete Input Search */}
          <div ref={searchRef} className="max-w-md mx-auto lg:mx-0 mb-4 lg:mb-6 relative z-50">
            <div
              className={`w-full flex items-center gap-3 h-12 px-4 bg-[var(--bg-surface)] border rounded-xl transition-all shadow-sm ${isSearchFocused
                ? 'border-[var(--brand)] ring-2 ring-[var(--focus-ring)] ring-opacity-50'
                : 'border-[var(--divider)] hover:border-[var(--brand)]'
                }`}
              style={{ boxShadow: '0 6px 20px 0 rgba(0,0,0,0.06)' }}
            >
              <Search className="w-5 h-5 text-[var(--text-secondary)] flex-shrink-0" />
              <input
                id="hero-search-input"
                type="text"
                readOnly
                placeholder="Search apps, extensions, guides, blogs..."
                value={searchQuery}
                onClick={(e) => {
                  e.currentTarget.blur();
                  window.dispatchEvent(new Event('open-search-modal'));
                }}
                onFocus={(e) => {
                  e.currentTarget.blur();
                  window.dispatchEvent(new Event('open-search-modal'));
                }}
                className="flex-1 bg-transparent outline-none text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] text-sm font-['Inter',sans-serif] cursor-pointer"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="p-1 hover:bg-[var(--chip-bg)] rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all focus:outline-none cursor-pointer"
                  aria-label="Clear search"
                >
                  <Plus className="w-4 h-4 rotate-45" />
                </button>
              )}
            </div>

            {/* Autocomplete Suggestions Box (Temporarily Disabled)
            {isSearchFocused && searchQuery.trim().length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 z-50">
                <div
                  className="bg-[var(--bg-surface)]/70 backdrop-blur-md border border-[var(--divider)] rounded-2xl font-['Inter',sans-serif] overflow-hidden w-full shadow-lg"
                >
                  <div className="max-h-60 overflow-y-auto py-2">
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-[var(--text-secondary)] text-center">
                      No matches found
                    </div>
                  ) : (
                    <>
                      <div className="px-4 py-1 text-[10px] font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-1">
                        Suggestions
                      </div>
                      {searchResults.slice(0, 5).map((result) => {
                        const typeLabel =
                          result.type === 'app'
                            ? 'App'
                            : result.type === 'extension'
                              ? 'Extension'
                              : result.type === 'guide'
                                ? 'Guide'
                                : 'Blog';

                        const typeBgColor =
                          result.type === 'app'
                            ? 'bg-blue-500/10 text-blue-500'
                            : result.type === 'extension'
                              ? 'bg-purple-500/10 text-purple-500'
                              : result.type === 'guide'
                                ? 'bg-amber-500/10 text-amber-500'
                                : 'bg-rose-500/10 text-rose-500';

                        return (
                          <button
                            key={`${result.type}-${result.id}`}
                            onClick={() => handleSuggestionClick(result)}
                            className="w-full flex items-center justify-between px-4 py-2.5 text-xs text-left hover:bg-[var(--chip-bg)] transition-colors gap-3 cursor-pointer"
                          >
                            <span className="font-medium text-[var(--text-primary)] truncate flex-1">
                              {result.name}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium flex-shrink-0 ${typeBgColor}`}>
                              {typeLabel}
                            </span>
                          </button>
                        );
                      })}
                      {searchResults.length > 5 && (
                        <button
                          onClick={() => onNavigate?.(`/search?q=${encodeURIComponent(searchQuery.trim())}`)}
                          className="w-full text-center px-4 py-2 border-t border-[var(--divider)]/30 text-[var(--brand)] hover:bg-[var(--chip-bg)] transition-colors text-xs font-semibold block cursor-pointer"
                        >
                          View all {searchResults.length} results
                        </button>
                      )}
                    </>
                  )}
                </div>
                </div>
              </div>
            )}
            */}
          </div>

          {/* Social Buttons - Centered Icon Only flex-row */}
          <div className="flex justify-center lg:justify-start gap-4 mb-4 lg:mb-8">
            {socialLinks.map((social, index) => {
              let displayClass = 'flex';
              if (social.showDesktop && !social.showMobile) {
                displayClass = 'hidden md:flex';
              } else if (!social.showDesktop && social.showMobile) {
                displayClass = 'flex md:hidden';
              } else if (!social.showDesktop && !social.showMobile) {
                displayClass = 'hidden';
              }

              return (
                <button
                  key={index}
                  onClick={() => window.open(social.link, '_blank')}
                  className={`w-12 h-12 bg-[var(--bg-surface)] hover:bg-[var(--chip-bg)] border border-[var(--divider)] text-[var(--text-primary)] rounded-xl transition-all items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] hover:scale-105 active:scale-95 group cursor-pointer ${displayClass}`}
                  title={social.label}
                  aria-label={social.label}
                >
                  <div className="transition-transform group-hover:scale-110 text-[var(--text-primary)] flex-shrink-0 flex items-center justify-center">
                    {social.icon}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Avatar */}
        <div className="hidden lg:flex items-center justify-center relative mx-auto">
          <div className="relative w-full max-w-lg">
            <div className="animate-float">
              <div className="relative">
                <img
                  src={avatarImage}
                  alt="Miyomi Mascot"
                  height={280}
                  width={280}
                  className="relative z-10 object-contain"
                  {...HIGH_FETCH_PRIORITY}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Desktop Features / Community Card */}
      <div className="hidden md:block mb-8 relative z-10">
        <div className="">
          <h2 className="text-2xl font-bold text-[#1e3a8a] dark:text-[#60a5fa] font-['Poppins',sans-serif] mb-2 flex items-center gap-2">
            Made for the Community <span className="text-2xl">❤️</span>
          </h2>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-6 flex items-center">
            Miyomi helps anime, manga and novel fans discover:
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {directoryLinks}
          </div>

          <div className="flex items-center gap-2 pt-4">
            <Sparkles className="w-5 h-5 text-amber-500 flex-shrink-0" />
            <h3 className="text-[var(--text-primary)] font-bold text-lg">
              Everything organized in one searchable place.
            </h3>
          </div>
        </div>
      </div>

      {/* Mobile Features / Community Card */}
      <div className="md:hidden relative z-10">
        <div className="pt-4">
          <h2 className="text-lg font-bold text-[var(--brand)] font-['Poppins',sans-serif] mb-1">
            Explore the directory
          </h2>
          <p className="text-sm text-[var(--text-secondary)] font-['Inter',sans-serif] mb-3">
            Miyomi helps anime, manga and novel fans discover:
          </p>

          <div className="space-y-1 mb-5">
            {directoryLinks}
            <div className="flex items-start gap-3 py-2">
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-[var(--text-primary)] text-sm mb-0.5">Other resources</h3>
                <p className="text-xs text-[var(--text-secondary)] leading-snug">like links to App's socials, FAQs and more</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <p className="text-xs text-[var(--text-secondary)] font-medium leading-tight">
              Everything organized in one searchable place.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
