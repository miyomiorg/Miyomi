export const MAX_ARTICLE_IMAGE_BYTES = 8 * 1024 * 1024;

const formats = {
  'image/png': { ext: 'png', valid: (b: Uint8Array) => b.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((x, i) => b[i] === x) },
  'image/jpeg': { ext: 'jpg', valid: (b: Uint8Array) => b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255 },
  'image/webp': { ext: 'webp', valid: (b: Uint8Array) => b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP' },
} as const;

export type ArticleImage = { url: string; width: number; height: number };

export async function articleImageExtension(file: File): Promise<string | null> {
  const format = Object.hasOwn(formats, file.type) ? formats[file.type as keyof typeof formats] : undefined;
  if (!format || file.size === 0 || file.size > MAX_ARTICLE_IMAGE_BYTES) return null;
  return format.valid(new Uint8Array(await file.slice(0, 12).arrayBuffer())) ? format.ext : null;
}

export async function uploadArticleImage(file: File, extension: string, key: string, transport = fetch): Promise<ArticleImage> {
  const form = new FormData();
  // Don't send a potentially identifying local filename to the image host.
  form.append('image', file, 'miyomi-' + crypto.randomUUID() + '.' + extension);
  const endpoint = new URL('https://api.imgbb.com/1/upload');
  endpoint.searchParams.set('key', key);
  const response = await transport(endpoint.toString(), {
    method: 'POST',
    body: form,
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('Provider request failed');
  const body = await response.json<{ success?: boolean; data?: { url?: string; width?: string | number; height?: string | number } }>();
  if (body?.success !== true || typeof body.data?.url !== 'string') throw new Error('Invalid provider response');
  const url = new URL(body.data.url);
  const width = Number(body.data.width);
  const height = Number(body.data.height);
  if (url.origin !== 'https://i.ibb.co' || url.username || url.password ||
      !Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1) {
    throw new Error('Invalid hosted image');
  }
  // Never return the provider key, source filename or deletion URL.
  return { url: url.href, width, height };
}
