import { sql } from 'drizzle-orm';
import { apps, extensions, ratings } from '../../db/schema.ts';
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
  const image = /^[\w-]+$/.test(key) ? `/og/${group}/${key}${suffix}.png?v=2` : '/og-banner.png';
  const overview = summary.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return { image, description: [rating, ...details, overview].filter(Boolean).join(' · ') };
}

// If the vote total changed since the build, the score-free version is still
// accurate. For a brand new entry never serve the SPA's HTML as a PNG.
export async function listingImage(env: Bindings, url: URL) {
  const match = /^\/og\/(apps|extensions)\/([\w-]+)(\/[1-5]\.\d-\d+)?\.png$/.exec(url.pathname);
  if (!match) return new Response(null, { status: 404 });
  const [, group, key, variant] = match;
  const base = '/og/' + group + '/' + key + '.png';
  const paths = variant ? [url.pathname, base] : [base];
  for (const path of [...paths, '/og-banner.png']) {
    const response = await env.ASSETS.fetch(new URL(path, url.origin));
    if (response.ok && response.headers.get('content-type')?.startsWith('image/png')) {
      if (path === url.pathname) return response;
      const result = new Response(response.body, response);
      result.headers.set('Cache-Control', 'public, max-age=300');
      return result;
    }
    await response.body?.cancel();
  }
  return new Response(null, { status: 404 });
}
