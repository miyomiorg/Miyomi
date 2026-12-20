import { Hono } from 'hono';
import { expect, it, vi } from 'vitest';
import type { AppEnv } from '../worker/lib/http.ts';
import { applyScreens, appScreensRouter } from '../worker/routes/admin/app-screens.ts';
import { prepareAppPayload } from '../worker/routes/admin/content.ts';
import { maxThumbBytes, readScreens, screenKey } from '../src/utils/appScreenshots.ts';

const limit = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../worker/lib/rate-limit.ts', () => ({ consumeLimit: limit }));

const pixel = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoGAAwAAUAmJaACdLoAA5gA/vtV4/+lwf/S4P/pcH/pcH8bss4bpAAA', 'base64');
const id = '002242ec-32cb-4d0e-9fa0-b7af1e4e04ff';
const saved = [{ id, alt: 'Library' }];

function fixture() {
  const objects = new Map();
  const bucket = {
    put: vi.fn(async (key, _stream, options) => objects.set(key, options)),
    head: vi.fn(async key => objects.get(key)),
    delete: vi.fn(async key => objects.delete(key)),
  };
  function upload(role = 'admin', thumb = pixel) {
    const api = new Hono<AppEnv>();
    api.use('*', async (c, next) => {
      if (role !== 'guest') {
        c.set('adminId', 'tester');
        c.set('role', role as 'moderator' | 'admin');
        c.set('permissions', []);
      }
      await next();
    });
    api.route('/upload', appScreensRouter);
    const body = new FormData();
    body.append('app', 'test');
    body.append('thumb', new File([thumb], 'preview.webp', { type: 'image/webp' }));
    body.append('full', new File([pixel], 'screen.webp', { type: 'image/webp' }));
    return api.request('/upload', { method: 'POST', body }, { MIYOMI_MEDIA: bucket });
  }
  return { upload, bucket, objects };
}

it('accepts only unique internal image IDs and bounded plain descriptions', () => {
  expect(readScreens(saved)).toEqual(saved);
  expect(readScreens([])).toEqual([]);
  for (const value of [[...saved, ...saved], [{ id: 'https://example.org/image' }],
    [{ id, alt: 'x'.repeat(141) }], [1, 2, 3, 4], 'text']) expect(readScreens(value)).toBeUndefined();
});

it('ignores raw gallery metadata and preserves existing items on unrelated edits', async () => {
  const { payload } = prepareAppPayload({ metadata: { screenshots: saved, highlights: ['Free'] } });
  expect(payload.metadata).toEqual({ highlights: ['Free'] });
  expect(await applyScreens(payload, undefined, saved, undefined, undefined, 'test')).toBe(true);
  expect(payload.metadata).toEqual({ highlights: ['Free'], screenshots: saved });
  const cleared = prepareAppPayload(payload).payload;
  expect(await applyScreens(cleared, [], saved, undefined, undefined, 'test')).toBe(true);
  expect(cleared.metadata).toEqual({ highlights: ['Free'] });
});

it('requires app write access, upload quota and a valid size-limited image pair', async () => {
  const { upload, bucket } = fixture();
  expect((await upload('guest')).status).toBe(401);
  expect((await upload('moderator')).status).toBe(403);
  limit.mockResolvedValueOnce(false);
  expect((await upload()).status).toBe(429);
  expect((await upload('admin', Buffer.from('broken'))).status).toBe(400);
  expect((await upload('admin', Buffer.alloc(maxThumbBytes + 1))).status).toBe(400);
  expect(bucket.put).not.toHaveBeenCalled();
});

it('persists a matched pair, checking ownership and availability before first attachment', async () => {
  const { upload, bucket, objects } = fixture();
  const result = await upload();
  expect(result.status).toBe(201);
  const { id } = (await result.json()).data;
  expect(objects.get(screenKey(id)).httpMetadata.contentType).toBe('image/webp');
  const attach = (app = 'test', user = 'tester') =>
    applyScreens({}, [{ id }], [], bucket as never, user, app);
  expect(await attach()).toBe(true);
  expect(await attach('other')).toBe(false);
  expect(await attach('test', 'other')).toBe(false);
  objects.delete(screenKey(id, true));
  expect(await attach()).toBe(false);
});
