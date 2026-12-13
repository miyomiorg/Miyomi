import { ListingPagination } from '../components/ListingPagination';
import { extensionsApi } from '../services/api';
import { useDataCache } from '../hooks/useDataCache';
import { useDetailTitle } from '../hooks/usePageTitle';
import React, { useState } from 'react';
import { ListingAbout } from '../components/ListingAbout';
import { ListingBadges } from '../components/ListingBadges';
import { Download, Copy, Globe, Clock, PlayCircle, BookOpen, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { m as motion } from 'motion/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppGridCard } from '../components/AppGridCard';
import { CommunityRating } from '../components/CommunityRating';
import '../styles/detail-v5.css';
import { FlagDisplay } from '../components/FlagDisplay';
import { useAccentColor } from '../hooks/useAccentColor';
import { useExtension } from '../hooks/useExtension';
import { DetailActions } from '../components/DetailActions';
import { RepositoryStatus } from '../components/RepositoryStatus';
import { EntryNotice } from '../components/EntryNotice';
import { BackButton } from '../components/BackButton';
import { ReportModal } from '../components/ReportModal';
import { useAppMeta } from '../hooks/useAppMeta';
import { Skeleton } from '../components/ui/skeleton';
import { PlatformIcon } from '../components/admin/CommunityUrlInput';
import { detectPlatform, getPlatform } from '../utils/communityPlatforms';

import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from '../components/ui/carousel';
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures';
import { getProviderIcon, resolveGitProvider } from '../utils/gitProviders';
import { YouTubeEmbed } from '../components/YouTubeEmbed';

interface ExtensionDetailPageProps {
  extensionId: string;
  onNavigate?: (path: string) => void;
}

export function ExtensionDetailPage({ extensionId, onNavigate }: ExtensionDetailPageProps) {
  const { extension, loading: extensionLoading } = useExtension(extensionId);
  useDetailTitle('extensions', extensionLoading, extension?.name, extension?.seoTitle);
  const { apps: allApps } = useAppMeta();

  // Smart redirect: if accessed via UUID/ID instead of slug, update URL to canonical slug
  React.useEffect(() => {
    if (extension?.slug && extensionId !== extension.slug) {
      const search = window.location.search || '';
      const hash = window.location.hash || '';
      window.history.replaceState(window.history.state, '', `/extensions/${extension.slug}${search}${hash}`);
    }
  }, [extension?.slug, extensionId]);


  const accentColor = useAccentColor({
    logoUrl: extension?.logoUrl,
    preferredColor: extension?.accentColor,
    defaultColor: 'var(--brand)',
  });
  const [logoError, setLogoError] = useState(false);


  const { data: compatible } = useDataCache(
    'compatible:extension:' + extensionId,
    () => extensionsApi.compatible(extensionId),
    { ttl: 60_000, refreshOnExpiry: true }
  );
  const supportedApps = React.useMemo(() => {
    if (!extension) return [];
    return allApps.filter(app =>
      (compatible ?? extension.supportedApps ?? []).some(appEntry =>
        appEntry.toLowerCase() === app.name.toLowerCase() ||
        appEntry.toLowerCase() === (app.slug || '').toLowerCase() ||
        appEntry === app.id
      ) ||
      (app.supportedExtensions ?? []).some(extEntry =>
        extEntry.toLowerCase() === extension.name.toLowerCase() ||
        extEntry.toLowerCase() === (extension.slug || '').toLowerCase() ||
        extEntry === extension.id ||
        extEntry.toLowerCase() === extensionId.toLowerCase()
      )
    );
  }, [extension, extensionId, allApps, compatible]);

  const location = useLocation();
  const navigate = useNavigate();


  const [api, setApi] = useState<CarouselApi>();

  const [isReportOpen, setIsReportOpen] = useState(false);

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


  const handleBackClick = () => {
    if (location.state?.fromNavigation || (window.history.state && window.history.state.idx > 0)) {
      navigate(-1);
    } else {
      if (onNavigate) {
        onNavigate('/extensions');
      } else {
        navigate('/extensions');
      }
    }
  };

  const copyToClipboard = async (value: string, message = 'URL copied!') => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(message);
    } catch {
      toast.error('Could not copy. Allow clipboard access and try again.');
    }
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return 'Unknown';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  const resolvedGitProvider = React.useMemo(() => resolveGitProvider(extension?.gitProvider, extension?.github), [extension?.gitProvider, extension?.github]);

  if (extensionLoading) {
    return (
      <div className="max-w-7xl mx-auto">
        <Skeleton className="w-32 h-6 mb-6" />
        <section className="v5-hero" aria-busy="true">
          <Skeleton className="h-[72px] w-[72px] rounded-2xl" />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-5/6 max-w-md" />
          <Skeleton className="h-12 w-full max-w-md rounded-xl" />
        </section>
      </div>
    );
  }

  if (!extension) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="text-center py-16 sm:py-24">
          <div className="text-6xl sm:text-8xl mb-6 opacity-30">🕶️</div>
          <h3 className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-2" style={{ fontSize: '20px', fontWeight: 600 }}>
            Extension restricted or not found
          </h3>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-6">
            Only approved extensions are visible to the public.
          </p>
          <button
            onClick={handleBackClick}
            className="px-6 py-3 bg-[var(--brand)] hover:bg-[var(--brand-strong)] text-white rounded-xl transition-all font-['Inter',sans-serif]"
            style={{ fontWeight: 600 }}
          >
            Explore Extensions
          </button>
        </div>
      </div>
    );
  }

  const ProviderIcon = getProviderIcon(resolvedGitProvider);
  const region = extension.language || extension.region;
  const summary = extension.shortDescription || extension.info || extension.overview;
  const installUrls = (extension.installUrls?.length ? extension.installUrls : [
    { label: 'Auto Install', url: extension.autoUrl, type: 'auto' },
    { label: 'Copy URL', url: extension.manualUrl, type: 'copy' },
  ]).filter(entry => entry.url?.trim());

  const installActions = installUrls.length > 0 && (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2">
      {installUrls.map((entry, index) => {
        const auto = entry.type === 'auto';
        const label = entry.label || (auto ? 'Auto Install' : 'Copy URL');
        const Icon = auto ? Download : Copy;
        return (
          <button
            key={index}
            type="button"
            className={index === 0 ? 'v5-primary' : 'flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--chip-bg)] px-4 py-3 font-semibold text-[var(--text-primary)] hover:text-[var(--brand)]'}
            onClick={() => auto
              ? window.open(entry.url, '_blank', 'noopener,noreferrer')
              : copyToClipboard(entry.url, `${label} copied to clipboard!`)}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        );
      })}
    </div>
  );
  const tutorials = extension.tutorials ?? [];
  const hasTutorials = tutorials.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="v5-detail max-w-7xl mx-auto"
    >
      <ReportModal isOpen={isReportOpen} onClose={() => setIsReportOpen(false)} targetType="extension" targetId={extension.id} targetName={extension.name} pageUrl={window.location.href} />

      {/* Top Bar (Back Button + Actions) */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 sm:mb-6">
        <BackButton onClick={handleBackClick} />

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
        >
          <DetailActions
            targetType="extensions"
            targetId={extension.id}
            targetName={extension.name}
            onReportClick={() => setIsReportOpen(true)}
            onShareClick={() => handleShare(extension.name, window.location.href)}
          />
        </motion.div>
      </div>

      <EntryNotice text={extension.moderatorNote} severity={extension.noteSeverity} sticky={extension.noticeSticky} entryKey={`extension:${extension.id}`} />

      <section className="v5-hero">
        {extension.logoUrl && !logoError ? (
          <img
            className="v5-logo"
            src={extension.logoUrl}
            alt=""
            width={72}
            height={72}
            onError={() => setLogoError(true)}
          />
        ) : (
          <div className="v5-logo grid place-items-center text-3xl font-bold text-white" style={{ backgroundColor: accentColor }} aria-hidden="true">
            {extension.name.charAt(0)}
          </div>
        )}
        <h1>{extension.name}</h1>
        <RepositoryStatus status={extension.devStatus} />
        {extension.author && <div className="v5-credits"><span>by {extension.author}</span></div>}
        {summary && <p className="v5-summary"><span className={extension.shortDescription?.trim() ? undefined : "line-clamp-3"}>{summary}</span></p>}
        <ListingBadges tags={extension.types} platforms={extension.platforms}>
          {region && <FlagDisplay region={region} size="medium" />}
        </ListingBadges>
        {installActions}
        {extension.lastUpdated && (
          <div className="v5-credits">
            <Clock className="h-4 w-4" />
            <span>Updated {formatDate(extension.lastUpdated)}</span>
          </div>
        )}
        {(extension.github || extension.website || !!extension.socialUrls?.length) && (
          <div className="v5-links">
            {extension.github && (
              <a href={extension.github} target="_blank" rel="noopener noreferrer">
                <ProviderIcon className="h-4 w-4" />
                {resolvedGitProvider === 'Other' ? 'Repository' : resolvedGitProvider}
              </a>
            )}
            {extension.website && (
              <a href={extension.website} target="_blank" rel="noopener noreferrer">
                <Globe className="h-4 w-4" />
                Website
              </a>
            )}
            {extension.socialUrls?.map((url, index) => {
              const platformId = detectPlatform(url);
              return (
                <a key={index} href={url} target="_blank" rel="noopener noreferrer">
                  <PlatformIcon platformId={platformId} className="h-4 w-4" />
                  {getPlatform(platformId).label}
                </a>
              );
            })}
          </div>
        )}
      </section>

      <CommunityRating type="extension" id={extension.id} />
      <ListingAbout name={extension.name} description={extension.overview} highlights={extension.highlights} />

      {/* Supported Apps Section */}
      {supportedApps.length > 0 && (
        <div className="mb-6 sm:mb-8">
          <h2
            className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-4"
            style={{ fontSize: '24px', fontWeight: 600 }}
          >
            Compatible Apps
          </h2>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-4" style={{ fontSize: '15px' }}>
            This source is compatible with the following apps:
          </p>

          <Carousel
            setApi={setApi}
            opts={{
              align: "start",
              loop: true,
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
              {supportedApps.map((app) => (
                <CarouselItem key={app.id} className="pl-4 basis-1/2 md:basis-1/2 lg:basis-1/3">
                  <div className="h-full">
                    <AppGridCard
                      hideLikes
                      appId={app.id}
                      name={app.name}
                      description={app.shortDescription || app.description}
                      tags={app.contentTypes as any}
                      platforms={app.platforms as any}
                      accentColor={app.accentColor}
                      logoUrl={app.logoUrl}
                      downloads={app.downloads}

                      forkOf={app.forkOf}
                      upstreamUrl={app.upstreamUrl}
                      href={`/software/${app.slug || app.id}`}
                      onClick={() => onNavigate?.(`/software/${app.slug || app.id}`)}
                    />
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
            <ListingPagination api={api} />
          </Carousel>
        </div>
      )}

      {/* Tutorials & Guides Section */}
      {hasTutorials && (
        <div className="mb-6 sm:mb-8">
          <h2
            className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-4"
            style={{ fontSize: '24px', fontWeight: 600 }}
          >
            Tutorials & Guides
          </h2>
          <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] mb-4" style={{ fontSize: '15px' }}>
            Learn how to get the most out of {extension.name} with curated walkthroughs and documentation.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {tutorials.map((tutorial: any, index: number) => {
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

      {/* Support Information */}
      <div className="mb-6 sm:mb-8">
        <h2
          className="text-[var(--text-primary)] font-['Poppins',sans-serif] mb-4"
          style={{ fontSize: '24px', fontWeight: 600 }}
        >
          Support Information
        </h2>
        <div className="bg-[var(--bg-surface)] border border-[var(--divider)] rounded-2xl p-6" style={{ boxShadow: '0 6px 20px 0 rgba(0,0,0,0.08)' }}>
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-[var(--chip-bg)] flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="text-xs">📦</span>
              </div>
              <div>
                <div className="text-[var(--text-primary)] font-['Inter',sans-serif] mb-1" style={{ fontWeight: 600, fontSize: '14px' }}>
                  Installation Method
                </div>
                <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] text-sm">
                  {installUrls.length === 0 && 'Check the project links for installation instructions.'}
                  {installUrls.some(entry => entry.type === 'auto') && 'Open the install link in a compatible app. '}
                  {installUrls.some(entry => entry.type !== 'auto') && 'Copy the repository URL and add it in your app.'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-[var(--chip-bg)] flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="text-xs">🔄</span>
              </div>
              <div>
                <div className="text-[var(--text-primary)] font-['Inter',sans-serif] mb-1" style={{ fontWeight: 600, fontSize: '14px' }}>
                  Updates
                </div >
                <p className="text-[var(--text-secondary)] font-['Inter',sans-serif] text-sm">
                  Check your app’s extension settings for updates.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
