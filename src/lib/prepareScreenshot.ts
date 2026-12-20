import { maxFullBytes, maxThumbBytes, screenUrl, type Screenshot } from '../utils/appScreenshots';
import { http } from '../services/api/http';

export type DraftScreen = {
  id?: string; alt?: string; thumb: string; full: string;
  files?: { thumb: Blob; full: Blob };
};

export function storedScreen(row: Screenshot): DraftScreen {
  return { ...row, thumb: screenUrl(row.id, true), full: screenUrl(row.id) };
}

export async function prepareScreenshot(input: Blob): Promise<DraftScreen> {
  if (!/^image\/(png|jpeg|webp)$/.test(input.type) || input.size > 8 * 1024 * 1024) {
    throw Error('Choose a PNG, JPG or WebP up to 8 MB.');
  }
  const bitmap = await createImageBitmap(input).catch(() => { throw Error('Could not read the image.'); });
  const canvas = document.createElement('canvas');
  async function encode(thumb: boolean) {
    const limit = thumb ? maxThumbBytes : maxFullBytes;
    for (const edge of thumb ? [480, 400, 320] : [1920, 1600, 1280]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) break;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of thumb ? [.78, .70] : [.87, .81]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
        if (blob?.type !== 'image/webp') throw Error('This browser cannot save WebP. Try Chrome or Edge.');
        if (blob.size <= limit) return blob;
      }
    }
    throw Error('Try a smaller screenshot.');
  }
  try {
    if (bitmap.width * bitmap.height > 16777216) throw Error('Choose an image under 16 megapixels.');
    const thumb = await encode(true);
    const full = await encode(false);
    return { thumb: URL.createObjectURL(thumb), full: URL.createObjectURL(full), files: { thumb, full } };
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

// If a later image or the app save fails, retry only the unfinished uploads.
const completed = new WeakMap<Blob, string>();
export async function saveScreens(rows: DraftScreen[], app: string) {
  const items: Screenshot[] = [];
  for (const row of rows) {
    let id = row.id ?? (row.files && completed.get(row.files.full));
    if (!id && row.files) {
      const data = new FormData();
      data.append('app', app);
      data.append('thumb', row.files.thumb, 'thumb.webp');
      data.append('full', row.files.full, 'full.webp');
      id = (await http.postForm<{ id: string }>('/admin/app-screens', data)).id;
      completed.set(row.files.full, id);
    }
    if (!id) throw Error('Screenshot unavailable. Select it again.');
    items.push({ id, alt: row.alt?.trim() || undefined });
  }
  return items;
}
