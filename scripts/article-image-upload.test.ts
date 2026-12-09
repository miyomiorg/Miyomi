import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_ARTICLE_IMAGE_BYTES } from '../worker/lib/imgbb.ts';
import { articleImagesRouter } from '../worker/routes/admin/article-images.ts';
import type { AppEnv } from '../worker/lib/http.ts';

const { consume } = vi.hoisted(() => ({ consume: vi.fn(async () => true) }));
vi.mock('../worker/lib/rate-limit.ts', () => ({ consumeLimit: consume }));

const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAvSURBVFhH7c6hAQAACMOwnc7n4DkATERNVVKp/ix7XAcAAAAAAAAAAAAAAAAAADCbsfxqM57u1AAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const url = 'https://i.ibb.co/example/cover.png';
const key = 'TEST-KEY-NOT-REAL';
const binding = (config = true) => (config ? { IMGBB_API_KEY: key } : {}) as AppEnv['Bindings'];

function request(image = new File([png], 'personal-name.png', { type: 'image/png' })) {
  const body = new FormData();
  body.append('image', image);
  return new Request('https://miyomi.test/api/admin/article-images', { method: 'POST', body });
}

function app(kind: 'admin' | 'moderator' | 'guest' = 'admin') {
  const app = new Hono<AppEnv>();
  app.use('*', async (c, next) => {
    if (kind !== 'guest') {
      c.set('adminId', 'local-test-editor');
      c.set('role', kind);
      c.set('permissions', []);
    }
    await next();
  });
  app.route('/api/admin/article-images', articleImagesRouter);
  return app;
}

afterEach(() => {
  vi.unstubAllGlobals();
  consume.mockClear().mockResolvedValue(true);
});

describe('article image upload', () => {
  it('forwards one file and returns only the original HTTPS URL and dimensions', async () => {
    const transport = vi.fn(async (endpoint: string, init: RequestInit) => {
      expect(new URL(endpoint).origin).toBe('https://api.imgbb.com');
      expect(new URL(endpoint).searchParams.get('key')).toBe(key);
      expect(init.method).toBe('POST');
      expect(init.redirect).toBe('manual');
      const file = (init.body as FormData).get('image') as File;
      expect(file.name).toMatch(/^miyomi-.*\.png$/);
      expect(file.name).not.toContain('personal-name');
      return Response.json({
        success: true,
        data: { url, display_url: 'https://i.ibb.co/display.png', width: '1200', height: '675', delete_url: 'https://ibb.co/private-delete' },
      });
    });
    vi.stubGlobal('fetch', transport);
    const res = await app().fetch(request(), binding());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ success: true, data: { url, width: 1200, height: 675 } });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(consume).toHaveBeenCalledWith(undefined, 'local-test-editor', 'article-image-upload', 600, 20);
  });

  it('blocks users without a session or without blog write permission', async () => {
    const transport = vi.fn();
    vi.stubGlobal('fetch', transport);
    expect((await app('guest').fetch(request(), binding())).status).toBe(401);
    expect((await app('moderator').fetch(request(), binding())).status).toBe(403);
    expect(transport).not.toHaveBeenCalled();
  });

  it('keeps existing paste-URL workflow available if no secret is installed', async () => {
    const res = await app().fetch(request(), binding(false));
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).toContain('paste an image URL');
  });

  it('rejects unsupported, mislabeled, oversized and rate-limited uploads', async () => {
    const transport = vi.fn();
    vi.stubGlobal('fetch', transport);
    expect((await app().fetch(request(new File(['hi'], 'x.svg', { type: 'image/svg+xml' })), binding())).status).toBe(415);
    expect((await app().fetch(request(new File(['not png'], 'x.png', { type: 'image/png' })), binding())).status).toBe(415);
    const big = new Uint8Array(MAX_ARTICLE_IMAGE_BYTES + 1);
    big.set(png);
    expect((await app().fetch(request(new File([big], 'x.png', { type: 'image/png' })), binding())).status).toBe(413);
    consume.mockResolvedValueOnce(false);
    expect((await app().fetch(request(), binding())).status).toBe(429);
    expect(transport).not.toHaveBeenCalled();
  });

  it('rejects unexpected host URLs and avoids exposing provider errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      success: true,
      data: { url: 'https://example.test/cover.png', width: 1200, height: 675 },
    })));
    expect((await app().fetch(request(), binding())).status).toBe(502);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('provider-key=' + key); }));
    const failed = await app().fetch(request(), binding());
    expect(failed.status).toBe(502);
    expect(await failed.text()).not.toContain(key);
  });
});

it('uses the bound bucket for public article URLs and keeps provider credentials server-side', async () => {
  const put = vi.fn(async () => ({ etag: 'fixture' }));
  const transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  const res = await app().fetch(request(), {
    ...binding(), MIYOMI_MEDIA: { put } as unknown as R2Bucket,
  });
  expect(res.status).toBe(201);
  const body = await res.json() as { data: { url: string } };
  expect(body.data.url).toMatch(/^https:\/\/cdn\.miyomi\.app\/articles\/[a-f0-9-]{36}\.png$/);
  expect(put).toHaveBeenCalledWith(new URL(body.data.url).pathname.slice(1), expect.anything(),
    expect.objectContaining({ httpMetadata: expect.objectContaining({ contentType: 'image/png' }) }));
  expect(transport).not.toHaveBeenCalled();
});

it('rejects signature-only and appended content before writing to the bucket', async () => {
  const put = vi.fn();
  for (const file of [
    new File([png.slice(0, 12)], 'fake.png', { type: 'image/png' }),
    new File([png, '<html>extra</html>'], 'extra.png', { type: 'image/png' }),
    new File([Uint8Array.of(255, 216, 255, 217)], 'fake.jpg', { type: 'image/jpeg' }),
    new File(['RIFF0000WEBP'], 'fake.webp', { type: 'image/webp' }),
    new File([png], 'wrong.jpg', { type: 'image/jpeg' }),
  ]) {
    const res = await app().fetch(request(file), { MIYOMI_MEDIA: { put } } as unknown as AppEnv['Bindings']);
    expect(res.status).toBe(415);
  }
  expect(put).not.toHaveBeenCalled();
});

it('keeps storage errors private and never forwards a failed R2 upload to ImgBB', async () => {
  const transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  const put = vi.fn().mockRejectedValue(new Error('private bucket detail'));
  const res = await app().fetch(request(), {
    ...binding(), MIYOMI_MEDIA: { put } as unknown as R2Bucket,
  });
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain('private bucket detail');
  expect(transport).not.toHaveBeenCalled();
});
