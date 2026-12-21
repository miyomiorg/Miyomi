import { Hono } from 'hono';
import { and, eq, sql } from 'drizzle-orm';
import { createDb } from '../../lib/db.ts';
import { apps } from '../../db/schema.ts';
import { scanScreens, screenQueue, storeWebsite, websiteImages } from '../../lib/screen-queue.ts';
import { fail, ok, requireAdmin, requireResource, type AppEnv } from '../../lib/http.ts';
import { articleImageExtension } from '../../lib/imgbb.ts';
import { consumeLimit } from '../../lib/rate-limit.ts';
import { maxFullBytes, maxThumbBytes, readScreens, screenKey } from '../../../src/utils/appScreenshots.ts';

// Accept the static WebP formats produced by canvas. Check dimensions before
// storing either file, without decoding pixels on the Worker.
export async function screenDimensions(file: File, thumb: boolean) {
  if (file.type !== 'image/webp' || file.size > (thumb ? maxThumbBytes : maxFullBytes) ||
      await articleImageExtension(file) !== 'webp') return;
  const view = new DataView(await file.arrayBuffer());
  const cap = thumb ? 480 : 1920;
  let frame: number[] | undefined;
  let canvas: number[] | undefined;
  for (let pos = 12; pos + 8 <= view.byteLength;) {
    const tag = view.getUint32(pos);
    const size = view.getUint32(pos + 4, true);
    const data = pos + 8;
    if (tag === 0x56503858 && pos === 12 && size === 10) { // VP8X
      if (view.getUint8(data) & 2) return;
      canvas = [4, 7].map(i => 1 + (view.getUint32(data + i, true) & 0xffffff));
    } else if (tag === 0x56503820 && !frame && size >= 10) { // VP8
      frame = [6, 8].map(i => view.getUint16(data + i, true) & 0x3fff);
    } else if (tag === 0x5650384c && !frame && size >= 5) { // VP8L
      const packed = view.getUint32(data + 1, true);
      frame = [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)];
    } else if (tag !== 0x414c5048 && tag !== 0x49434350) return; // ALPH, ICCP
    pos = data + size + (size % 2);
  }
  if (!frame || frame.some((v, i) => !v || v > cap || (canvas && v !== canvas[i]))) return;
  return frame;
}

export const appScreensRouter = new Hono<AppEnv>();

appScreensRouter.get('/queue', requireAdmin(), requireResource('apps', 'write'), async c => {
  c.header('Cache-Control', 'private, no-store');
  return ok(c, await screenQueue(c.env));
});

appScreensRouter.post('/scan', requireAdmin(), requireResource('apps', 'write'), async c => {
  if (!await consumeLimit(c.env.DB, c.get('adminId')!, 'screen-scan', 600, 45)) {
    return fail(c, 429, 'Scan paused. Background checks will continue.');
  }
  return ok(c, { checked: await scanScreens(c.env, 6) });
});

appScreensRouter.post('/scan/website', requireAdmin(), requireResource('apps', 'write'), async c => {
  if (!await consumeLimit(c.env.DB, c.get('adminId')!, 'screen-site', 600, 120)) {
    return fail(c, 429, 'Please resume website checks in ten minutes.');
  }
  const body = await c.req.json().catch(() => null);
  if (typeof body?.site !== 'string' || body.site.length > 2048) return fail(c, 400, 'Invalid website.');
  const urls = websiteImages(body.site, body.urls, new URL(c.req.url).origin);
  if (urls.length) await storeWebsite(c.env, body.site, urls);
  return ok(c, null);
});

// Approve only the selected app and only if nobody edited it during review.
appScreensRouter.put('/approve/:id', requireAdmin(), requireResource('apps', 'write'), async c => {
  const body = await c.req.json().catch(() => null);
  const id = c.req.param('id');
  const screens = readScreens(body?.screenshots);
  if (!screens?.length || typeof body.version !== 'string' ||
      !await applyScreens({}, screens, undefined, c.env.MIYOMI_MEDIA, c.get('adminId'), id)) {
    return fail(c, 400, 'Select valid screenshots for this app.');
  }
  const updated = await createDb(c.env.DB).update(apps).set({
    metadata: sql`json_set(coalesce(${apps.metadata}, '{}'), '$.screenshots', json(${JSON.stringify(screens)}))`,
    updatedAt: new Date().toISOString(),
  }).where(and(eq(apps.id, id), eq(apps.status, 'approved'), eq(apps.updatedAt, body.version),
    sql`coalesce(json_array_length(${apps.metadata}, '$.screenshots'), 0) = 0`))
    .returning({ id: apps.id });
  if (!updated.length) return fail(c, 409, 'This app changed during review. Reload the queue.');
  return ok(c, null);
});

appScreensRouter.post('/', requireAdmin(), requireResource('apps', 'write'), async c => {
  const bucket = c.env.MIYOMI_MEDIA;
  const owner = c.get('adminId');
  if (!owner) return fail(c, 401, 'Sign in to upload screenshots.');
  if (!bucket) return fail(c, 503, 'Screenshot storage is unavailable.');
  try {
    if (!await consumeLimit(c.env.DB, owner, 'app-screen-upload', 600, 30)) {
      return fail(c, 429, 'Wait a few minutes before uploading more screenshots.');
    }
    const form = await c.req.formData().catch(() => null);
    const small = form?.get('thumb');
    const large = form?.get('full');
    const app = form?.get('app');
    if (!(small instanceof File) || !(large instanceof File) || typeof app !== 'string' || !app || app.length > 100) {
      return fail(c, 400, 'Missing screenshot pair.');
    }
    const thumb = await screenDimensions(small, true);
    const full = await screenDimensions(large, false);
    if (!thumb || !full || Math.abs(full[0] * thumb[1] - full[1] * thumb[0]) > Math.max(...full)) {
      return fail(c, 400, 'Choose another screenshot. The WebP pair is invalid.');
    }
    const id = crypto.randomUUID();
    const options = {
      httpMetadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' },
      customMetadata: { owner, app },
    };
    if (!await bucket.put(screenKey(id), large.stream(), options)) throw Error();
    try {
      if (!await bucket.put(screenKey(id, true), small.stream(), options)) throw Error();
    } catch {
      await bucket.delete(screenKey(id));
      throw Error();
    }
    return ok(c, { id }, 201);
  } catch {
    return fail(c, 503, 'Could not upload the screenshot. Please retry.');
  }
});

// Edits from older clients must not clear a gallery. Only verify newly attached
// objects, so ordinary saves and reordering incur zero storage requests.
export async function applyScreens(payload: Record<string, unknown>, requested: unknown,
  previous: unknown, bucket: R2Bucket | undefined, owner: string | undefined, app: string) {
  const saved = readScreens(previous) ?? [];
  const next = requested === undefined ? saved : readScreens(requested);
  if (!next) return false;
  for (const { id } of next) {
    if (saved.some(item => item.id === id)) continue;
    if (!bucket || !owner) return false;
    const files = await Promise.all([bucket.head(screenKey(id)), bucket.head(screenKey(id, true))]);
    if (files.some(file => file?.customMetadata?.app !== app || file.customMetadata.owner !== owner)) return false;
  }
  if (next.length) payload.metadata = { ...(payload.metadata as object), screenshots: next };
  return true;
}
