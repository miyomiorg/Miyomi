import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { articleImageExtension, MAX_ARTICLE_IMAGE_BYTES, uploadArticleImage } from '../../lib/imgbb.ts';
import { consumeLimit } from '../../lib/rate-limit.ts';
import { fail, ok, requireAdmin, requireResource, type AppEnv } from '../../lib/http.ts';

export const articleImagesRouter = new Hono<AppEnv>();
articleImagesRouter.post('/',
  requireAdmin(),
  requireResource('blog_posts', 'write'),
  bodyLimit({
    maxSize: MAX_ARTICLE_IMAGE_BYTES + 64 * 1024,
    onError: c => fail(c, 413, 'Image is too large. The limit is 8 MB.'),
  }),
  async c => {
    const key = c.env.IMGBB_API_KEY?.trim();
    const bucket = c.env.MIYOMI_MEDIA;
    if (!bucket && !key) return fail(c, 503, 'Image uploads are not configured. You can still paste an image URL.');
    if (!(c.req.header('content-type') ?? '').toLowerCase().startsWith('multipart/form-data;')) {
      return fail(c, 415, 'Choose a PNG, JPEG or WebP image to upload.');
    }

    let form: FormData;
    try { form = await c.req.formData(); }
    catch { return fail(c, 400, 'Could not read the upload. Please choose your image again.'); }
    // The legacy Workers type declares getAll as string[], but modern multipart
    // parsing returns File parts. Check the actual runtime value before use.
    const files: unknown[] = form.getAll('image');
    const file = files[0];
    if (files.length !== 1 || !(file instanceof File)) return fail(c, 400, 'Choose exactly one image.');
    if (file.size > MAX_ARTICLE_IMAGE_BYTES) return fail(c, 413, 'Image is too large. The limit is 8 MB.');

    let extension: string;
    try {
      const detected = await articleImageExtension(file);
      if (!detected) return fail(c, 415, 'Choose a valid PNG, JPEG or WebP image.');
      extension = detected;
      const id = c.get('adminId');
      if (!id) return fail(c, 401, 'Admin sign-in required.');
      if (!await consumeLimit(c.env.DB, id, 'article-image-upload', 600, 20)) {
        return fail(c, 429, 'Too many uploads. Wait a few minutes and try again.');
      }
    } catch {
      return fail(c, 503, 'Image uploads are temporarily unavailable.');
    }

    try {
      if (bucket) {
        const path = 'articles/' + crypto.randomUUID() + '.' + extension;
        const object = await bucket.put(path, file.stream(), {
          httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
        });
        if (!object) throw new Error('Storage rejected image');
        return ok(c, { url: 'https://cdn.miyomi.app/' + path }, 201);
      }
      return ok(c, await uploadArticleImage(file, extension, key!), 201);
    } catch {
      // Provider errors can contain the credential-bearing request URL.
      return fail(c, 502, 'Image upload failed. Try again or paste an image URL.');
    }
  },
);
