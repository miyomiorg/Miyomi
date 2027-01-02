import { BookOpen, ChevronRight, Newspaper, Puzzle, Search, Smartphone, Youtube } from 'lucide-react';
import { blogIntent } from '../lib/lazyPage';
import { Link } from 'react-router-dom';
import { DiscordIcon } from '../components/DiscordIcon';
import { TelegramIcon } from '../components/TelegramIcon';
import { useSeasonalAsset } from '../hooks/useSeasonalAsset';

const sections = [
  { path: '/software', title: 'Software', description: 'Find a reader or player', icon: Smartphone },
  { path: '/extensions', title: 'Extensions', description: 'Add sources to your app', icon: Puzzle },
  { path: '/guides', title: 'Guides', description: 'Get help with setup', icon: BookOpen },
  { path: '/blog', title: 'Blog', description: 'Read news and reviews', icon: Newspaper },
];

function XLogo({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const socials = [
  { label: 'Discord', href: 'https://discord.gg/hfYtH9hrRm', icon: DiscordIcon },
  { label: 'X', href: 'https://x.com/iiTachiyomi', icon: XLogo },
  { label: 'Telegram', href: 'https://t.me/iitachiyomi', icon: TelegramIcon },
  { label: 'YouTube', href: 'https://www.youtube.com/@iitachiyomi', icon: Youtube },
];

// React 18 forwards the lowercase attribute to the browser.
const HIGH_FETCH_PRIORITY = { fetchpriority: 'high' };

export function HomePage() {
  const mascot = useSeasonalAsset('homeAvatar', '/polic.webp');

  return (
    <div className="mx-auto max-w-3xl pt-5 text-[var(--text-primary)] sm:pt-10 md:pt-[clamp(1rem,6vh,5rem)]">
      <header className="text-center">
        <div className="flex items-center justify-center gap-3 md:gap-5">
          <img
            src={mascot}
            alt=""
            width={104}
            height={112}
            className="h-20 w-[4.5rem] object-contain md:h-28 md:w-[6.5rem]"
            {...HIGH_FETCH_PRIORITY}
          />
          <h1 className="sr-only md:not-sr-only font-['Poppins',sans-serif] font-extrabold leading-none tracking-tight md:text-6xl">
            Miyomi
          </h1>
        </div>
        <p className="mt-3 text-base leading-relaxed text-balance md:mt-5 md:text-xl">
          Apps, extensions and guides for manga, anime and novels.
        </p>
      </header>

      <button
        id="hero-search-input"
        type="button"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k s"
        onClick={() => window.dispatchEvent(new Event('open-search-modal'))}
        className="mt-6 flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-xl border border-[var(--text-secondary)]/70 bg-[var(--bg-surface)] px-4 text-left text-[var(--text-secondary)] transition-colors hover:border-[var(--brand)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand)] md:mt-10 md:min-h-16 md:px-5 md:text-lg"
      >
        <Search className="size-5 text-[var(--text-primary)] md:size-6" aria-hidden="true" />
        Search Miyomi
        <kbd aria-hidden="true" className="ml-auto hidden rounded-md border border-current/50 px-2 py-0.5 font-sans text-sm md:block">
          Ctrl K
        </kbd>
      </button>

      <nav aria-label="Directory" className="mt-4 grid md:mt-7 md:grid-cols-2 md:gap-x-8">
        {sections.map(({ path, title, description, icon: Icon }) => (
          <Link
            key={path}
            to={path}
            {...(path === '/blog' ? blogIntent : {})}
            className="group flex min-h-20 items-center gap-3 border-b border-[var(--divider)] px-1 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] md:min-h-28 md:gap-4 md:px-3 md:[&:nth-last-child(-n+2)]:border-b-0"
          >
            <Icon className="size-6 shrink-0 text-[var(--brand)] md:size-8" strokeWidth={1.8} aria-hidden="true" />
            <div className="flex-1">
              <h2 className="text-lg font-bold leading-snug tracking-tight group-hover:underline underline-offset-4 md:text-xl">{title}</h2>
              <p className="text-sm leading-normal text-[var(--text-secondary)] md:text-base">{description}</p>
            </div>
            <ChevronRight className="size-5 shrink-0 text-[var(--text-secondary)] group-hover:text-[var(--brand)]" aria-hidden="true" />
          </Link>
        ))}
      </nav>

      <nav aria-label="Community" className="mt-5 flex flex-wrap items-center justify-between sm:justify-center sm:gap-x-8 md:mt-10 md:gap-x-14">
        {socials.map(({ label, href, icon: Icon }) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded text-sm font-medium hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] md:gap-2 md:text-base"
          >
            <Icon className="size-5" aria-hidden="true" />
            <span className={label === 'X' ? 'sr-only' : 'max-[360px]:sr-only'}>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
