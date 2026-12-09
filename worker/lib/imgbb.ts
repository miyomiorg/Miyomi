export const MAX_ARTICLE_IMAGE_BYTES = 8 * 1024 * 1024;

function matches(bytes: Uint8Array, offset: number, value: string) {
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false;
  }
  return true;
}

// Validate container boundaries without decompressing untrusted pixel data.
function validPng(bytes: Uint8Array, view: DataView) {
  if (bytes.length < 58 || !matches(bytes, 0, '\x89PNG\r\n\x1a\n') ||
      view.getUint32(8) !== 13 || !matches(bytes, 12, 'IHDR') ||
      !view.getUint32(16) || !view.getUint32(20)) return false;

  let hasPixels = false;
  for (let pos = 33; pos + 12 <= bytes.length;) {
    const size = view.getUint32(pos);
    const end = pos + 12 + size;
    if (end > bytes.length) return false;
    if (matches(bytes, pos + 4, 'IDAT') && size > 0) hasPixels = true;
    if (matches(bytes, pos + 4, 'IEND')) return hasPixels && size === 0 && end === bytes.length;
    pos = end;
  }
  return false;
}

function validJpeg(bytes: Uint8Array, view: DataView) {
  if (bytes.length < 24 || view.getUint16(0) !== 0xffd8 ||
      view.getUint16(bytes.length - 2) !== 0xffd9) return false;

  let hasFrame = false;
  let pos = 2;
  while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
    while (bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (pos + 2 > bytes.length) return false;
    const size = view.getUint16(pos);
    if (size < 2 || pos + size > bytes.length) return false;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (size < 11 || !view.getUint16(pos + 3) || !view.getUint16(pos + 5)) return false;
      hasFrame = true;
    }
    if (marker === 0xda) return hasFrame && size >= 8 && pos + size < bytes.length - 2;
    pos += size;
  }
  return false;
}

function validWebp(bytes: Uint8Array, view: DataView) {
  if (bytes.length < 26 || !matches(bytes, 0, 'RIFF') || !matches(bytes, 8, 'WEBP') ||
      view.getUint32(4, true) !== bytes.length - 8) return false;

  let hasFrame = false;
  let pos = 12;
  while (pos + 8 <= bytes.length) {
    const size = view.getUint32(pos + 4, true);
    const end = pos + 8 + size + (size % 2);
    if (end > bytes.length) return false;
    if (matches(bytes, pos, 'VP8 ') && size >= 10 && matches(bytes, pos + 11, '\x9d\x01\x2a')) hasFrame = true;
    if (matches(bytes, pos, 'VP8L') && size >= 5 && bytes[pos + 8] === 0x2f) hasFrame = true;
    if (matches(bytes, pos, 'ANMF') && size > 24) {
      // Animated frames can carry a separate alpha chunk before the VP8 data.
      let frame = pos + 24;
      if (matches(bytes, frame, 'ALPH')) {
        const alphaSize = view.getUint32(frame + 4, true);
        frame += 8 + alphaSize + (alphaSize % 2);
      }
      if (frame + 8 < end && matches(bytes, frame, 'VP8')) hasFrame = true;
    }
    pos = end;
  }
  return hasFrame && pos === bytes.length;
}

const formats = {
  'image/png': { ext: 'png', valid: validPng },
  'image/jpeg': { ext: 'jpg', valid: validJpeg },
  'image/webp': { ext: 'webp', valid: validWebp },
} as const;

export type ArticleImage = { url: string; width: number; height: number };

export async function articleImageExtension(file: File): Promise<string | null> {
  const format = Object.hasOwn(formats, file.type) ? formats[file.type as keyof typeof formats] : undefined;
  if (!format || file.size === 0 || file.size > MAX_ARTICLE_IMAGE_BYTES) return null;
  const buffer = await file.arrayBuffer();
  return format.valid(new Uint8Array(buffer), new DataView(buffer)) ? format.ext : null;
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
