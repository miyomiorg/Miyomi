import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { cardSprites } from './og/cardSprites.mjs';
import { seoRouter } from '../worker/routes/pages/seo';
import type { Bindings } from '../worker/env';

const sqlite = new DatabaseSync(':memory:');
afterAll(() => sqlite.close());
const dir = new URL('../worker/db/drizzle/', import.meta.url);
for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
  sqlite.exec(readFileSync(new URL(file, dir), 'utf8'));
}
const id = '35f16db8-d54a-4c69-898a-88eefb646033';
sqlite.exec(`
  INSERT INTO apps (id, name, slug, status, version, last_release_date, short_description)
    VALUES ('${id}', 'Reader', 'reader', 'approved', 'v1.2', '2026-12-02', 'Read & listen');
  INSERT INTO extensions (id, name, slug, status, last_updated)
    VALUES ('${id}', 'Source', 'source', 'approved', '2026-09-01');
  INSERT INTO ratings (item_type,item_id,voter_id,score) VALUES
    ('extension','${id}','fixture-a',4), ('extension','${id}','fixture-b',5);
  INSERT INTO apps (id, name, slug, status, og_image_url) VALUES
    ('custom','Custom','custom','approved','https://cdn.example/own.png'),
    ('unlisted','Unlisted','unlisted','pending','https://cdn.example/private.png');
  INSERT INTO guides (id, title, slug, status, content_format) VALUES
    ('${id}', 'New guide', 'new-guide', 'published', 'html'),
    ('private', 'Draft', 'draft', 'draft', 'html');
`);
const sprites = cardSprites();
const env = {
  DB: { prepare: (sql: string) => ({
    bind: (...args: string[]) => ({
      raw: async () => sqlite.prepare(sql).all(...args).map(row => Object.values(row)),
    }),
  }) },
  ASSETS: { fetch: async (url: URL | Request) => {
    const path = new URL(url instanceof Request ? url.url : url.href).pathname;
    if (path === '/og/card-sprites.bin') return new Response(sprites);
    if (['/og/extensions/source/4.5-2.png', '/og/extensions/source.png', '/og-banner.png'].includes(path)) {
      return new Response(path, { headers: { 'Content-Type': 'image/png' } });
    }
    return new Response('<head></head>', { headers: { 'Content-Type': 'text/html' } });
  } },
} as unknown as Bindings;
const get = (path: string) => seoRouter.request('https://miyomi.app' + path, {}, env);

it('returns app art even through its UUID, keeps SEO copy and never invents a score', async () => {
  const html = await (await get('/software/' + id)).text();
  expect(html).toContain('name="description" content="Read &amp; listen"');
  expect(html).toContain('No ratings yet · v1.2 · Released Dec 2, 2026 · Read &amp; listen');
  expect(html).toContain('property="og:image" content="https://miyomi.app/og/apps/reader.png?v=3"');
  expect(html).not.toContain('4.5/5');
});

it('uses real extension votes and the reported date for both preview protocols', async () => {
  const html = await (await get('/extensions/source')).text();
  expect(html.match(/★ 4.5\/5 \(2 ratings\) · Reported update Sep 1, 2026/g)).toHaveLength(2);
  expect(html.match(/\/og\/extensions\/source\/4\.5-2\.png/g)).toHaveLength(2);
  expect(html).not.toContain('fixture-');
});

it('preserves custom covers and keeps pending listings private', async () => {
  expect(await (await get('/software/custom')).text()).toContain('https://cdn.example/own.png');
  const hidden = await get('/software/unlisted');
  expect(hidden.status).toBe(404);
  expect(await hidden.text()).not.toContain('private.png');
});

it('keeps existing static images and refuses to paint an arbitrary score', async () => {
  for (const [path, expected] of [
    ['/og/extensions/source/4.5-2.png?v=2', '/og/extensions/source/4.5-2.png'],
    ['/og/extensions/source/4.7-3.png?v=2', '/og/extensions/source.png'],
  ]) {
    const response = await get(path);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(await response.text()).toBe(expected);
  }
  expect((await get('/og/apps/invalid.html')).status).toBe(404);
  for (const path of ['/og/apps/missing.png', '/og/apps/unlisted.png', '/og/guides/draft.png']) {
    expect((await get(path)).status).toBe(404);
  }
});

async function preview(path: string, expected: string) {
  const html = await (await get(path)).text();
  const image = 'https://miyomi.app' + expected + '?v=3';
  expect(html).toContain('property="og:image" content="' + image + '"');
  expect(html).toContain('name="twitter:image" content="' + image + '"');
  expect(html).toContain('name="twitter:card" content="summary_large_image"');
  const response = await get(expected + '?v=3');
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('image/png');
  const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()), { checkCRC: true });
  expect([png.width, png.height]).toEqual([1200, 630]);
  return png.data;
}

it('draws distinct post-build app and guide cards without invented stars', async () => {
  const app = await preview('/software/reader', '/og/apps/reader.png');
  const guide = await preview('/guides/' + id, '/og/guides/new-guide.png');
  expect(app.equals(guide)).toBe(false);
  expect(app.includes(Buffer.from([255, 209, 122, 255]))).toBe(false);
});

it('uses the real new aggregate when an extension gains a vote between builds', async () => {
  sqlite.exec(`INSERT INTO ratings (item_type,item_id,voter_id,score)
    VALUES ('extension','${id}','fixture-c',5)`);
  try {
    const data = await preview('/extensions/source', '/og/extensions/source/4.7-3.png');
    expect(data.includes(Buffer.from([255, 209, 122, 255]))).toBe(true);
  } finally {
    sqlite.exec("DELETE FROM ratings WHERE voter_id='fixture-c'");
  }
});

it('an audited revision supersedes the static extension image and keeps real ratings',async ()=>{
  sqlite.prepare("INSERT INTO catalog_history(actor,request_id,entity,item,label,action,risk) VALUES ('fixture','test','extensions',?,'Source','restore',0)").run(id);
  const url='/og/extensions/source/4.5-2.png?v=3&rev=1';
  const html=await (await get('/extensions/source')).text();
  expect(html).toContain(url.replace('&','&amp;'));
  const img=await get(url);
  expect(img.status).toBe(200);
  expect(PNG.sync.read(Buffer.from(await img.arrayBuffer())).width).toBe(1200);
  expect((await get(url+'2')).status).toBe(404);
});
