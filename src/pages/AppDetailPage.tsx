import { ListingPagination } from '../components/ListingPagination';
import { appsApi } from '../services/api';
import { useDataCache } from '../hooks/useDataCache';
import { useDetailTitle } from '../hooks/usePageTitle';
import React from 'react';
import { AppLogo } from '../components/AppLogo';
import { CommunityRating } from '../components/CommunityRating';
import { RepositoryStatus } from '../components/RepositoryStatus';
import { ListingAbout } from '../components/ListingAbout';
import { ListingBadges } from '../components/ListingBadges';
import '../styles/detail-v5.css';
import { Download, Globe, PlayCircle, BookOpen, GitFork, ExternalLink } from 'lucide-react';
import { m as motion } from "motion/react";
import { useLocation, useNavigate } from 'react-router-dom';
import { ExtensionGridCard } from '../components/ExtensionGridCard';
import { Skeleton } from '../components/ui/skeleton';
import { useGitHubRelease } from '../hooks/useGitHubRelease';
import { GitHubReleaseMeta } from '../components/GitHubReleaseMeta';
import { useAccentColor } from '../hooks/useAccentColor';
import { DetailActions } from '../components/DetailActions';
import { BackButton } from '../components/BackButton';
import { ReportModal } from '../components/ReportModal';
import { useApp } from '../hooks/useApp';
import { useExtensions } from '../hooks/useExtensions';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from '../components/ui/carousel';
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures';
import { toast } from 'sonner';

import { detectPlatform, getPlatform } from '../utils/communityPlatforms';
import { PlatformIcon } from '../components/admin/CommunityUrlInput';
import { getProviderIcon, resolveGitProvider } from '../utils/gitProviders';
import { YouTubeEmbed } from '../components/YouTubeEmbed';
import { EntryNotice } from '../components/EntryNotice';

interface AppDetailPageProps {
  appId: string;
  onNavigate?: (path: string) => void;
}

export function AppDetailPage({ appId, onNavigate }: AppDetailPageProps) {
  const { app, loading: appLoading } = useApp(appId);
  useDetailTitle('software', appLoading, app?.name, app?.seoTitle);
  const { extensions: allExtensions } = useExtensions();

  // Smart redirect: if accessed via UUID/ID instead of slug, update URL to canonical slug
  React.useEffect(() => {
    if (app?.slug && appId !== app.slug) {
      const search = window.location.search || '';
      const hash = window.location.hash || '';
      window.history.replaceState(window.history.state, '', `/software/${app.slug}${search}${hash}`);
    }
  }, [app?.slug, appId]);

  const accentColor = useAccentColor({
    logoUrl: app?.logoUrl,
    preferredColor: app?.accentColor,
    defaultColor: 'var(--brand)',
  });

  const { data: compatible } = useDataCache(
    'compatible:app:' + appId,
    () => appsApi.compatible(appId),
    { ttl: 60_000, refreshOnExpiry: true }
  );
  const supportedExtensions = React.useMemo(() => {
    if (!app) return [];
    return allExtensions.filter(ext =>
      (compatible ?? app.supportedExtensions ?? []).some(extEntry =>
        extEntry.toLowerCase() === ext.name.toLowerCase() ||
        (ext.slug && extEntry.toLowerCase() === ext.slug.toLowerCase()) ||
        extEntry === ext.id
      ) ||
      (ext.supportedApps ?? []).some(appEntry =>
        appEntry.toLowerCase() === app.name.toLowerCase() ||
        (app.slug && appEntry.toLowerCase() === app.slug.toLowerCase()) ||
        appEntry === app.id ||
        appEntry.toLowerCase() === appId.toLowerCase()
      )
    );
  }, [app, appId, allExtensions, compatible]);

  const recommendedExtensions = supportedExtensions;

  const location = useLocation();
  const navigate = useNavigate();



  const [api, setApi] = React.useState<CarouselApi>();

  const [isReportOpen, setIsReportOpen] = React.useState(false);
  const handleShare = async (title: string, url: string) => {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied to clipboard!");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast.error('Unable to share this link.');
    }
  };



  const releaseInitialData = React.useMemo(() => (app ? {
    version: app.version,
    downloads: app.downloads,
    date: app.lastUpdated,
  } : undefined), [app?.downloads, app?.lastUpdated, app?.version]);

  const { release, loading: releaseLoading } = useGitHubRelease(
    app?.githubUrl,
    app?.lastUpdated,
    releaseInitialData
  );

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'Unknown';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const getGithubOwner = (githubUrl?: string) => {
    if (!githubUrl) return null;
    try {
      if (!githubUrl.startsWith('http')) {
        const [owner] = githubUrl.split('/');
        return owner || null;
      }
      const url = new URL(githubUrl);
      const [owner] = url.pathname.split('/').filter(Boolean);
      return owner || null;
    } catch (error) {
      console.warn('Failed to parse GitHub URL for owner:', error);
      return null;
    }
  };

  const authorInfo = React.useMemo(() => {
    if (!app) return null;
    const githubOwner = getGithubOwner(app.githubUrl);
    if (app.author) {
      return {
        name: app.author,
        url: githubOwner ? `https://github.com/${githubOwner}` : app.officialSite || null,
      };
    }
    if (githubOwner) {
      return {
        name: githubOwner,
        url: `https://github.com/${githubOwner}`,
      };
    }
    return null;
  }, [app]);

  const resolvedGitProvider = React.useMemo(() => resolveGitProvider(app?.gitProvider, app?.githubUrl), [app?.gitProvider, app?.githubUrl]);


  const handleBackClick = () => {
    if (location.state?.fromNavigation || (window.history.state && window.history.state.idx > 0)) {
      navigate(-1);
    } else {
      if (onNavigate) {
        onNavigate('/software');
      } else {
        navigate('/software');
      }
    }
  };



  if (appLoading) {
    return (
      <div className="max-w-7xl mx-auto">
        {/* Back Button Skeleton */}
        <Skeleton className="w-32 h-6 mb-6" />

        <section className="v5-hero" aria-busy="true">
          <Skeleton className="h-20 w-20 rounded-2xl" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-16 w-full max-w-md" />
          <Skeleton className="h-12 w-full max-w-md" />
        </section>

        {/* Content Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <div className="space-y-4">
              <Skeleton className="h-8 w-48" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Skeleton className="h-32 rounded-2xl" />
                <Skeleton className="h-32 rounded-2xl" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!app) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="text-center py-16 sm:py-24">
          <div className="text-6xl sm:text-8xl mb-6 opacity-30">🕶️</div>
          <h3 className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-2" style={{ fontSize: '20px', fontWeight: 600 }}>
            Item restricted or not found
          </h3>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-6">
            Only approved items are visible to the public.
          </p>
          <button
            onClick={handleBackClick}
            className="px-6 py-3 bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white rounded-xl transition-all font-['Inter',sans-serif]"
            style={{ fontWeight: 600 }}
          >
            Explore Apps
          </button>
        </div>
      </div>
    );
  }

  const tutorials = app.tutorials ?? [];
  const hasTutorials = tutorials.length > 0;

  const socialUrls = app.socialUrls?.length ? app.socialUrls : app.discordUrl ? [app.discordUrl] : [];
  const downloadUrl = app.getApp || release?.url;
  const ProviderIcon = getProviderIcon(resolvedGitProvider);
  const summary = app.shortDescription?.trim() || app.description;
  const forkLabel = 'Fork of ' + app.forkOf;
  // Legacy records can store a software slug instead of an external URL.
  const upstream = app.upstreamUrl && /^[\w-]+$/.test(app.upstreamUrl)
    ? '/software/' + app.upstreamUrl
    : app.upstreamUrl;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="v5-detail max-w-7xl mx-auto"
    >
      <ReportModal isOpen={isReportOpen} onClose={() => setIsReportOpen(false)} targetType="app" targetId={app.id} targetName={app.name} pageUrl={window.location.href} />

      {/* Top Bar (Back Button + Actions) */}
      <div className="flex flex-wrap items-center justify-between mb-3 sm:mb-6">
        <BackButton onClick={handleBackClick} />

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
        >
          <DetailActions
            targetType="app"
            targetId={app.id}
            targetName={app.name}
            onReportClick={() => setIsReportOpen(true)}
            onShareClick={() => handleShare(app.name, window.location.href)}
          />
        </motion.div>
      </div>

      <EntryNotice text={app.moderatorNote} severity={app.noteSeverity} sticky={app.noticeSticky} entryKey={`app:${app.id}`} />

      <section className="v5-hero">
        <AppLogo name={app.name} logoUrl={app.logoUrl} iconColor={accentColor}
          className="v5-logo" textClassName="text-3xl" roundedClass="rounded-2xl" eager />
        <h1>{app.name}</h1>
        <RepositoryStatus status={app.devStatus} />
        {(authorInfo || app.forkOf) && (
          <div className="v5-credits">
            {authorInfo && <span>by {authorInfo.url
              ? <a href={authorInfo.url} target="_blank" rel="noopener noreferrer">{authorInfo.name}</a>
              : <strong>{authorInfo.name}</strong>}</span>}
            {app.forkOf && (upstream
              ? <a className="v5-fork" href={upstream} title={forkLabel} aria-label={forkLabel}>
                  <GitFork size={18} aria-hidden />
                </a>
              : <span className="v5-fork" role="img" aria-label={forkLabel} title={forkLabel}>
                  <GitFork size={18} aria-hidden />
                </span>)}
          </div>
        )}
        {summary && <p className="v5-summary"><span className={app.shortDescription?.trim() ? undefined : "line-clamp-3"}>{summary}</span></p>}
        <ListingBadges tags={app.contentTypes} platforms={app.platforms} />
        {downloadUrl && (
          <a className="v5-primary" href={downloadUrl} target="_blank" rel="noopener noreferrer">
            <Download size={18} aria-hidden /> Get {app.name}
          </a>
        )}
        <GitHubReleaseMeta release={release} loading={releaseLoading} formatDate={formatDate}
          className="v5-release" justify="center" />
        {(app.githubUrl || app.officialSite || socialUrls.length > 0) && (
          <div className="v5-links">
            {app.githubUrl && (
              <a href={app.githubUrl} target="_blank" rel="noopener noreferrer">
                <ProviderIcon className="h-4 w-4" />
                {resolvedGitProvider === 'Other' ? 'Repository' : resolvedGitProvider}
              </a>
            )}
            {app.officialSite && <a href={app.officialSite} target="_blank" rel="noopener noreferrer">
              <Globe size={16} aria-hidden /> Website
            </a>}
            {socialUrls.map((url, index) => {
              const platformId = detectPlatform(url);
              return <a key={index} href={url} target="_blank" rel="noopener noreferrer">
                <PlatformIcon platformId={platformId} className="h-4 w-4" />
                {getPlatform(platformId).label}
              </a>;
            })}
          </div>
        )}
      </section>
      <CommunityRating type="app" id={app.id} />
      <ListingAbout name={app.name} description={app.description} highlights={app.highlights} />

      {/* Supported Extensions Section */}
      {recommendedExtensions.length > 0 && (
        <div className="mb-6 sm:mb-8">
          <h2
            className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-4"
            style={{ fontSize: '24px', fontWeight: 600 }}
          >
            Supported Extensions
          </h2>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-4" style={{ fontSize: '15px' }}>
            Extension sources compatible with {app.name}:
          </p>

          <Carousel
            setApi={setApi}
            opts={{
              align: "start",
              loop: true,
              dragFree: false,
            }}
            plugins={[
              WheelGesturesPlugin(),
            ]}
            className="w-full relative"
          >
            <div className="absolute -top-12 right-0 hidden sm:flex gap-2">
              <CarouselPrevious className="relative left-0 top-0 translate-y-0 h-8 w-8" />
              <CarouselNext className="relative right-0 top-0 translate-y-0 h-8 w-8" />
            </div>

            <CarouselContent className="-ml-4">
              {recommendedExtensions.map((ext) => (
                <CarouselItem key={ext.id} className="pl-4 basis-1/2 md:basis-1/2 lg:basis-1/3">
                  <div className="h-full">
                    <ExtensionGridCard
                      hideLikes
                      extension={ext}
                      onSelect={(extId) => onNavigate?.(`/extensions/${ext.slug || ext.id}`)}
                    />
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
            <ListingPagination api={api} />
          </Carousel>
        </div>
      )}


      {hasTutorials && (
        <div className="mb-6 sm:mb-8">
          <h2
            className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-4"
            style={{ fontSize: '24px', fontWeight: 600 }}
          >
            Tutorials & Guides
          </h2>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-4" style={{ fontSize: '15px' }}>
            Learn how to get the most out of {app.name} with curated walkthroughs and documentation.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {tutorials.map((tutorial, index) => {
              if (tutorial.type === 'video') {
                return (
                  <div
                    key={`${tutorial.type}-${index}`}
                    className="bg-[var(--bg-surface)] border border-[var(--divider)] rounded-2xl p-4 sm:p-5"
                    style={{ boxShadow: '0 6px 20px 0 rgba(0,0,0,0.08)' }}
                  >
                    <div className="mb-3">
                      <YouTubeEmbed url={tutorial.url} title={tutorial.title} />
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--chip-bg)] text-[var(--brand)]">
                        <PlayCircle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[var(--text-primary)] font-['Inter',sans-serif]" style={{ fontWeight: 600, fontSize: '15px' }}>
                          {tutorial.title}
                        </h3>
                        {tutorial.description && (
                          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] text-sm mt-1">
                            {tutorial.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <a
                  key={`${tutorial.type}-${index}`}
                  href={tutorial.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-3 rounded-2xl border border-[var(--divider)] bg-[var(--bg-surface)] p-4 sm:p-5 hover:border-[var(--brand)] hover:shadow-lg transition-all"
                  style={{ boxShadow: '0 6px 20px 0 rgba(0,0,0,0.06)' }}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--chip-bg)] text-[var(--brand)]">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[var(--text-primary)] font-['Inter',sans-serif] flex items-center gap-2" style={{ fontWeight: 600, fontSize: '15px' }}>
                        {tutorial.title}
                        {tutorial.type === 'external' && (
                          <ExternalLink className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
                        )}
                      </h3>
                      {tutorial.description && (
                        <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] text-sm mt-1">
                          {tutorial.description}
                        </p>
                      )}
                    </div>
                    <span className="ml-auto text-[var(--text-secondary)] group-hover:text-[var(--brand)] transition-colors">
                      &rarr;
                    </span>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      )}
    </motion.div>
  );
}
