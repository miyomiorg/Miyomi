import { and, eq, or, sql } from 'drizzle-orm';
import { apps, extensions, guides, ratings } from '../../db/schema.ts';
import { createDb } from '../../lib/db.ts';
import { guideIsPublic } from '../../lib/visibility.ts';
import { renderShareCard, type Card } from './share-card.ts';
import type { Bindings } from '../../env';

// This stays inside the indexed lookup for an approved listing. Only public
// aggregates are returned, never a visitor's own rating or identifier.
export function communityScore(kind: 'app' | 'extension') {
  const id = kind === 'app' ? apps.id : extensions.id;
  return sql<string>`(select json_array(avg(${ratings.score}), count(*))
    from ${ratings} where ${ratings.itemType} = ${kind} and ${ratings.itemId} = ${id})`
    .mapWith((value: string): [number | null, number] => JSON.parse(value));
}

export function shareDate(label: string, date?: string | null) {
  if (!date || !Number.isFinite(Date.parse(date))) return '';
  return label + ' ' + new Date(date).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function listingShare(group: 'apps' | 'extensions', item: {
  slug: string | null; id: string; score: [number | null, number];
}, summary: string, ...details: string[]) {
  const [average, count] = item.score;
  const stars = count && average ? average.toFixed(1) : '';
  const rating = stars ? `★ ${stars}/5 (${count} ${count === 1 ? 'rating' : 'ratings'})` : 'No ratings yet';
  const key = item.slug || item.id;
  const suffix = stars ? '/' + stars + '-' + count : '';
  const image = /^[\w-]+$/.test(key) ? `/og/${group}/${key}${suffix}.png?v=3` : '/og-banner.png';
  const overview = summary.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return { image, description: [rating, ...details, overview].filter(Boolean).join(' · ') };
}

// Keep the static card until an edit or restore invalidates it.
export function cardRevision(group: 'apps'|'extensions'|'guides') {
  const table = group === 'guides' ? guides : group === 'apps' ? apps : extensions;
  return sql<number|null>`(select max(revision) from catalog_history where entity=${group} and item=${table.id})`;
}

async function currentCard(env: Bindings, group: string, key: string): Promise<(Card & { revision:number|null }) | undefined> {
  const db = createDb(env.DB);
  if (group === 'guides') {
    const [guide] = await db.select({ revision: cardRevision('guides'), name: guides.seoTitle, title: guides.title })
      .from(guides).where(and(guideIsPublic(), or(eq(guides.slug, key), eq(guides.id, key)))).limit(1);
    return guide && { revision:guide.revision, label: 'GUIDE', name: guide.name || guide.title, tags: [] };
  }
  const app = group === 'apps';
  const table = app ? apps : extensions;
  const [row] = await db.select({
    revision: cardRevision(app ? 'apps' : 'extensions'), name: table.name, platforms: table.platforms, types: app ? apps.contentTypes : extensions.types,
    score: communityScore(app ? 'app' : 'extension'),
  }).from(table).where(and(eq(table.status, 'approved'), or(eq(table.slug, key), eq(table.id, key)))).limit(1);
  return row && {
    revision:row.revision, label: app ? 'APP' : 'EXTENSION', name: row.name, score: row.score,
    tags: [...(row.types || []), ...(row.platforms || [])],
  };
}

async function png(env: Bindings, origin: string, path: string) {
  const response = await env.ASSETS.fetch(new URL(path, origin));
  if (response.ok && response.headers.get('content-type')?.startsWith('image/png')) return response;
  await response.body?.cancel(); // Missing static assets can return the HTML app shell.
}

// Published after the build, or votes changed since then. Generate only
// the current public variant, never render score text supplied by a URL.
export async function listingImage(env: Bindings, url: URL) {
  const match = /^\/og\/(apps|extensions|guides)\/([\w-]{1,200})(\/[1-5]\.\d-\d{1,10})?\.png$/.exec(url.pathname);
  if (!match || (match[1] === 'guides' && match[3])) return new Response(null, { status: 404 });
  const [, group, key, variant] = match;
  const revision = url.searchParams.get('rev');
  const exact = revision ? undefined : await png(env, url.origin, url.pathname);
  if (exact) return exact;

  const cache = typeof caches === 'undefined' ? undefined : caches.default;
  const cacheKey = new Request(new URL(url.pathname + '?card=v3' + (revision ? '&rev='+encodeURIComponent(revision) : ''), url.origin));
  const hit = await cache?.match(cacheKey).catch(() => undefined);
  if (hit) return hit;
  const base = '/og/' + group + '/' + key + '.png';
  try {
    const card = await currentCard(env, group, key);
    if (!card || (revision && String(card.revision)!==revision)) return new Response(null, { status: 404 });
    const [average, count] = card.score ?? [];
    const current = average ? '/' + average.toFixed(1) + '-' + count : '';
    if (!variant || variant === current) {
      const response = await renderShareCard(env.ASSETS, url.origin, { ...card, score: variant ? card.score : undefined });
      await cache?.put(cacheKey, response.clone()).catch(() => undefined);
      return response;
    }
  } catch {
    console.warn('[og] Could not prepare current share image');
  }
  // Outdated links or unavailable artwork must never claim an incorrect score.
  const fallback = (variant && await png(env, url.origin, base)) || await png(env, url.origin, '/og-banner.png');
  if (!fallback) return new Response(null, { status: 404 });
  const result = new Response(fallback.body, fallback);
  result.headers.set('Cache-Control', 'public, max-age=60');
  return result;
}
