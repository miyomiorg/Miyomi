import { routeTitle, detailTitle, notFoundTitle } from '../../../src/lib/pageTitle.ts';
import { eq, or, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import type { Bindings } from '../../env';
import { cardRevision, communityScore, listingImage, listingShare, shareDate } from './listing-share.ts';
import { releaseIndex, withRelease } from '../../lib/app-releases.ts';
import { verifiedUpdate } from '../../lib/extension-updates.ts';
import { createDb } from '../../lib/db.ts';
import { isUuid, type AppEnv } from '../../lib/http.ts';
import { isPublicGuideStatus } from '../../lib/visibility.ts';
import { apps, blogPosts, extensions, guides } from '../../db/schema.ts';

/**
 * SEO tag injection — port of functions/[[path]].ts + functions/_lib/seo.ts.
 * Serves the Vite-built index.html with per-route meta/OG/JSON-LD tags,
 * now resolved from D1 instead of Supabase.
 */
export const SITE_NAME = 'Miyomi';
export const DEFAULT_DESCRIPTION =
  'Miyomi is a community-run directory for discovering manga, anime, light novel apps, extension repositories, setup guides, and useful resources.';
const DEFAULT_OG_IMAGE = '/og-banner.png';

export interface SeoData {
  title: string;
  description: string;
  socialDescription?: string;
  canonicalUrl: string;
  ogImage: string;
  ogType: 'website' | 'article';
  robots?: string;
  jsonLd?: Record<string, unknown>;
  status?: number;
}

export function escapeHtml(unsafe: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function stripHtml(html: string): string {
  if (!html) return '';
  return html.replace(/<[^>]*>?/gm, '').trim();
}

export function truncate(str: string, maxLen: number): string {
  if (!str) return '';
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen).trim() + '...';
}

function absoluteUrl(env: Bindings, path: string): string {
  const base = env.SITE_URL || 'https://miyomi.app';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${base.replace(/\/$/, '')}${cleanPath}`;
}

function absoluteImageUrl(env: Bindings, urlOrPath: string): string {
  if (!urlOrPath) return absoluteUrl(env, DEFAULT_OG_IMAGE);
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) return urlOrPath;
  return absoluteUrl(env, urlOrPath);
}

export function buildSeoTags(seo: SeoData): string {
  const { title, description, canonicalUrl, ogImage, ogType, robots, jsonLd } = seo;
  const et = escapeHtml(title);
  const ed = escapeHtml(description);
  const social = seo.socialDescription ? escapeHtml(truncate(seo.socialDescription, 250)) : ed;
  const ei = escapeHtml(ogImage);
  const ec = escapeHtml(canonicalUrl);
  const tags = [
    `<title>${et}</title>`,
    `<meta name="description" content="${ed}" />`,
    `<link rel="canonical" href="${ec}" />`,
    `<meta name="robots" content="${escapeHtml(robots || 'index,follow,max-image-preview:large')}" />`,
    `<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${et}" />`,
    `<meta property="og:description" content="${social}" />`,
    `<meta property="og:url" content="${ec}" />`,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `<meta property="og:image" content="${ei}" />`,
    `<meta property="og:image:alt" content="${et}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${et}" />`,
    `<meta name="twitter:description" content="${social}" />`,
    `<meta name="twitter:image" content="${ei}" />`,
    `<meta name="theme-color" content="#0f172a" />`,
  ];
  if (jsonLd) {
    tags.push(`<script type="application/ld+json">\n${safeJsonForScript(jsonLd)}\n</script>`);
  }
  return tags.join('\n    ');
}

/**
 * JSON for embedding inside <script>. Escapes every `<`, `>` and `&` (so no
 * `</script` in any letter case can close the element) plus the JS line
 * separators U+2028/U+2029.
 */
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function injectSeoIntoHtml(html: string, seo: SeoData): string {
  const metaTags = buildSeoTags(seo);
  // Function replacers: DB text must never be read as `$&` / `$'` patterns.
  if (html.includes('<!--SEO_START-->') && html.includes('<!--SEO_END-->')) {
    return html.replace(/<!--SEO_START-->[\s\S]*<!--SEO_END-->/, () => metaTags);
  }
  return html.replace('</head>', () => `\n    ${metaTags}\n  </head>`);
}

export function getDefaultSeo(env: Bindings, pathname: string): SeoData {
  return {
    title: routeTitle(pathname),
    description: DEFAULT_DESCRIPTION,
    canonicalUrl: absoluteUrl(env, pathname),
    ogImage: absoluteImageUrl(env, DEFAULT_OG_IMAGE),
    ogType: 'website',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      url: absoluteUrl(env, '/'),
      description: DEFAULT_DESCRIPTION,
    },
  };
}

/** Resolve per-route SEO data from D1 (port of the [[path]] handler logic) */
async function resolveSeo(env: Bindings, pathname: string, slug: string | null): Promise<SeoData> {
  const seo = getDefaultSeo(env, pathname);
  if (!slug) return seo;
  seo.title = routeTitle('/' + pathname.split('/')[1]);
  const db = createDb(env.DB);

  try {
    if (pathname.startsWith('/software/')) {
      const ref = slug;
      const cols = {
        revision:cardRevision('apps'), id: apps.id, slug: apps.slug, score: communityScore('app'),
        version: apps.version, lastReleaseDate: apps.lastReleaseDate, repoUrl: apps.repoUrl,
        name: apps.name, status: apps.status, seoTitle: apps.seoTitle, seoDescription: apps.seoDescription,
        shortDescription: apps.shortDescription, description: apps.description, ogImageUrl: apps.ogImageUrl,
      };
      // Read the directory's existing edge snapshot in parallel. No upstream fetch.
      const [[real], index] = await Promise.all([
        db.select(cols).from(apps)
          .where(isUuid(ref) ? or(eq(apps.id, ref), eq(apps.slug, ref)) : eq(apps.slug, ref)).limit(1),
        releaseIndex(new URL(seo.canonicalUrl).origin).catch(() => undefined),
      ]);
      if (real && real.status === 'approved') {
        seo.title = detailTitle('software', real.name, real.seoTitle);
        seo.description = real.seoDescription || real.shortDescription || real.description || `View ${real.name} on ${SITE_NAME}.`;
        const cached = withRelease(real, index).githubRelease;
        const version = (cached?.version || real.version || '').trim();
        const share = listingShare('apps', real, seo.description,
          /^(?:unknown|n\/a|latest)$/i.test(version) ? '' : truncate(version, 32),
          shareDate('Released', cached?.date || real.lastReleaseDate));
        seo.socialDescription = share.description;
        seo.ogImage = absoluteImageUrl(env, real.ogImageUrl || share.image + (real.revision ? '&rev='+real.revision : ''));
        seo.jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: real.name,
          description: seo.description,
          url: seo.canonicalUrl,
          applicationCategory: 'MultimediaApplication',
        };
      } else {
        seo.status = 404;
        seo.title = notFoundTitle;
        seo.robots = 'noindex,follow';
      }
    } else if (pathname.startsWith('/extensions/')) {
      const ref = slug;
      const cols = {
        revision:cardRevision('extensions'), id: extensions.id, slug: extensions.slug, score: communityScore('extension'),
        lastUpdated: extensions.lastUpdated, repoUrl: extensions.repoUrl, metadata: extensions.metadata,
        manualUrl: extensions.manualUrl, autoUrl: extensions.autoUrl,
        name: extensions.name, status: extensions.status, seoTitle: extensions.seoTitle,
        seoDescription: extensions.seoDescription, shortDescription: extensions.shortDescription,
        description: extensions.description, ogImageUrl: extensions.ogImageUrl,
      };
      const [real] = await db.select(cols).from(extensions)
        .where(isUuid(ref) ? or(eq(extensions.id, ref), eq(extensions.slug, ref)) : eq(extensions.slug, ref)).limit(1);
      if (real && real.status === 'approved') {
        seo.title = detailTitle('extensions', real.name, real.seoTitle);
        seo.description = real.seoDescription || real.shortDescription || real.description || `View ${real.name} extension source on ${SITE_NAME}.`;
        // No origin means verifiedUpdate only reads the scheduled D1 snapshot.
        const update = await verifiedUpdate(db, real).catch(() => null);
        const label = { catalogue: 'Catalogue updated', release: 'Latest release', activity: 'Source activity' };
        const share = listingShare('extensions', real, seo.description,
          shareDate(update ? label[update.kind] : 'Reported update', update?.date || real.lastUpdated));
        seo.socialDescription = share.description;
        seo.ogImage = absoluteImageUrl(env, real.ogImageUrl || share.image + (real.revision ? '&rev='+real.revision : ''));
        seo.jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'SoftwareSourceCode',
          name: real.name,
          description: seo.description,
          url: seo.canonicalUrl,
        };
      } else {
        seo.status = 404;
        seo.title = notFoundTitle;
        seo.robots = 'noindex,follow';
      }
    } else if (pathname.startsWith('/guides/')) {
      const ref = slug;
      // Only the first ~1000 chars of the body are needed for the summary.
      const cols = {
        revision:cardRevision('guides'), slug: guides.slug, title: guides.title, status: guides.status, seoTitle: guides.seoTitle,
        seoDescription: guides.seoDescription, description: guides.description, ogImageUrl: guides.ogImageUrl,
        authorName: guides.authorName, author: guides.author, createdAt: guides.createdAt, updatedAt: guides.updatedAt,
        contentHead: sql<string | null>`substr(coalesce(${guides.contentHtml}, ${guides.content}), 1, 1000)`,
      };
      const [real] = await db.select(cols).from(guides)
        .where(isUuid(ref) ? or(eq(guides.id, ref), eq(guides.slug, ref)) : eq(guides.slug, ref)).limit(1);
      if (real && isPublicGuideStatus(real.status)) {
        const summary = truncate(stripHtml(real.contentHead || ''), 150);
        seo.title = detailTitle('guides', real.title, real.seoTitle);
        seo.description = real.seoDescription || real.description || summary || `Read ${real.title} on ${SITE_NAME} Guides.`;
        seo.ogImage = absoluteImageUrl(env, real.ogImageUrl || `/og/guides/${real.slug || ref}.png?v=3` + (real.revision ? '&rev='+real.revision : ''));
        seo.ogType = 'article';
        seo.jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: real.title,
          description: seo.description,
          url: seo.canonicalUrl,
          author: { '@type': 'Person', name: real.authorName || real.author || 'Anonymous' },
          datePublished: real.createdAt,
          dateModified: real.updatedAt,
        };
      } else {
        seo.status = 404;
        seo.title = notFoundTitle;
        seo.robots = 'noindex,follow';
      }
    } else if (pathname.startsWith('/blog/')) {
      const ref = slug;
      const cols = {
        title: blogPosts.title, status: blogPosts.status, excerpt: blogPosts.excerpt, seoTitle: blogPosts.seoTitle,
        seoDescription: blogPosts.seoDescription, ogImageUrl: blogPosts.ogImageUrl, thumbnailUrl: blogPosts.thumbnailUrl,
        authorName: blogPosts.authorName, createdAt: blogPosts.createdAt, updatedAt: blogPosts.updatedAt,
        contentHead: sql<string | null>`substr(${blogPosts.content}, 1, 1000)`,
      };
      const [real] = await db.select(cols).from(blogPosts)
        .where(isUuid(ref) ? or(eq(blogPosts.id, ref), eq(blogPosts.slug, ref)) : eq(blogPosts.slug, ref)).limit(1);
      if (real && real.status === 'published') {
        const contentStr = real.excerpt || stripHtml(real.contentHead || '');
        const summary = truncate(contentStr, 150);
        seo.title = detailTitle('blog', real.title, real.seoTitle);
        seo.description = real.seoDescription || summary || `Read ${real.title} on the ${SITE_NAME} Blog.`;
        seo.ogImage = absoluteImageUrl(env, real.ogImageUrl || real.thumbnailUrl || `/og/blog/${ref}.png`);
        seo.ogType = 'article';
        seo.jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: real.title,
          description: seo.description,
          url: seo.canonicalUrl,
          author: { '@type': 'Person', name: real.authorName || 'Miyomi Admin' },
          datePublished: real.createdAt,
          dateModified: real.updatedAt,
        };
      } else {
        seo.status = 404;
        seo.title = notFoundTitle;
        seo.robots = 'noindex,follow';
      }
    }
  } catch (error) {
    console.error('[seo] resolve failed:', error);
    seo.status = 503;
  }
  return seo;
}

/** Serve index.html with injected SEO for the given pathname */
// index.html only changes with a deploy, and a deploy starts fresh isolates,
// so the template is read from ASSETS once per isolate.
let templateCache: Promise<string> | null = null;

async function loadTemplate(env: Bindings, origin: string): Promise<string | Response> {
  if (!templateCache) {
    const res = await env.ASSETS.fetch(new Request(`${origin}/`));
    if (!res.ok) return res;
    templateCache = res.text();
    templateCache.catch(() => { templateCache = null; });
  }
  return templateCache;
}

async function serveSeoPage(c: Context<AppEnv>, pathname: string, slug: string | null): Promise<Response> {
  const env = c.env;
  const [template, seo] = await Promise.all([
    loadTemplate(env, new URL(c.req.url).origin),
    resolveSeo(env, pathname, slug),
  ]);
  if (template instanceof Response) return template;
  const html = injectSeoIntoHtml(template, seo);
  return new Response(html, {
    status: seo.status || 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': seo.status === 503 ? 'no-store' : 'public, max-age=0, s-maxage=60',
    },
  });
}

/** Hono router with all SEO-processed page routes */
export const seoRouter = new Hono<AppEnv>();

seoRouter.get('/og/apps/*', c => listingImage(c.env, new URL(c.req.url)));
seoRouter.get('/og/extensions/*', c => listingImage(c.env, new URL(c.req.url)));
seoRouter.get('/og/guides/*', c => listingImage(c.env, new URL(c.req.url)));

seoRouter.get('/privacy', c => c.redirect('/privacy-policy', 301));

const staticPages = ['', 'software', 'extensions', 'guides', 'blog', 'faq', 'about', 'donate', 'submit', 'privacy-policy'];

for (const p of staticPages) {
  seoRouter.get(p === '' ? '/' : `/${p}`, (c) => serveSeoPage(c, c.req.path, null));
}

seoRouter.get('/software/:slug', (c) => serveSeoPage(c, c.req.path, c.req.param('slug')));
seoRouter.get('/extensions/:slug', (c) => serveSeoPage(c, c.req.path, c.req.param('slug')));
seoRouter.get('/guides/:slug', (c) => serveSeoPage(c, c.req.path, c.req.param('slug')));
seoRouter.get('/blog/:slug', (c) => serveSeoPage(c, c.req.path, c.req.param('slug')));
