import { project } from '../../utils/extensionTracking';

export type Candidate = { url: string; source: 'GitHub' | 'Website' };

// The editor's browser handles website discovery. The Worker checks GitHub only.
function siteUrl(value: string, base?: URL) {
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password &&
        url.origin !== window.location.origin &&
        /^[\w.-]+\.[a-z]{2,}$/i.test(url.hostname) &&
        !/\.(local|internal|localhost|lan|home|test)$/i.test(url.hostname) &&
        (!base || url.origin === base.origin)) return url;
  } catch { /* optional URL */ }
}

async function read(url: string, limit: number, signal: AbortSignal) {
  const response = await fetch(url, {
    credentials: url.startsWith('/api/admin/app-screens/preview/') ? 'same-origin' : 'omit',
    redirect: 'error', referrerPolicy: 'no-referrer',
    mode: 'cors', signal,
  });
  if (response.status === 404) return;
  if (!response.ok || !response.body) throw Error('Source unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw Error('Source is too large');
      chunks.push(value as Uint8Array<ArrayBuffer>);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return new Blob(chunks, { type: response.headers.get('content-type')?.split(';')[0] });
}

async function github(repo: string, signal: AbortSignal): Promise<Candidate[]> {
  const base = 'https://api.github.com/repos/' + repo + '/contents/';
  for (const path of ['fastlane/metadata/android/en-US/images/phoneScreenshots', 'screenshots', 'docs/screenshots']) {
    const body = await read(base + path, 512 * 1024, signal);
    if (!body) continue;
    const entries: unknown = JSON.parse(await body.text());
    if (!Array.isArray(entries)) continue;
    const found: Candidate[] = [];
    for (const file of entries) {
      const url = siteUrl(file?.download_url);
      if (file?.type === 'file' && file.size <= 8 * 1024 * 1024 &&
          url?.hostname === 'raw.githubusercontent.com' &&
          url.pathname.toLowerCase().startsWith('/' + repo.toLowerCase() + '/') &&
          /\.(png|jpe?g|webp)$/i.test(url.pathname)) {
        found.push({ url: url.href, source: 'GitHub' });
      }
    }
    if (found.length) return found.slice(0, 6);
  }
  return [];
}

async function website(page: URL, signal: AbortSignal): Promise<Candidate[]> {
  const body = await read(page.href, 512 * 1024, signal);
  if (!body || body.type !== 'text/html') return [];
  // Template contents stay inert. Neither scripts nor discovered markup are mounted.
  const template = document.createElement('template');
  template.innerHTML = await body.text();
  const urls = new Set<string>();
  for (const img of template.content.querySelectorAll('img')) {
    const url = siteUrl(img.getAttribute('src') || img.getAttribute('data-src') || '', page);
    if (!url || !/\.(png|jpe?g|webp)$/i.test(url.pathname)) continue;
    const text = url.pathname + ' ' + img.alt;
    if (/(screenshot|screen[-_ ]|preview|library|reader|settings|browse|history|[ -]view\b)/i.test(text) &&
        !/(icon|logo|banner|avatar)/i.test(text)) urls.add(url.href);
    if (urls.size === 6) break;
  }
  return Array.from(urls, url => ({ url, source: 'Website' }));
}

export async function findScreens(repoUrl: string, websiteUrl: string, signal: AbortSignal) {
  const repo = project(repoUrl);
  const site = siteUrl(websiteUrl);
  const result = await Promise.allSettled([
    repo ? github(repo, signal) : [],
    site ? website(site, signal) : [],
  ]);
  const matches = result.flatMap(entry => entry.status === 'fulfilled' ? entry.value : []);
  return [...new Map(matches.map(item => [item.url, item])).values()];
}

export async function candidateImage(candidate: Candidate, signal: AbortSignal) {
  const image = await read(candidate.url, 8 * 1024 * 1024, signal);
  // Freeze a GitHub demo before preview so the exact frame being approved
  // is shown, even on devices where the original would animate.
  if (image?.type === 'image/gif' && candidate.source === 'GitHub') {
    const header = new DataView(await image.slice(0, 10).arrayBuffer());
    const pixels = header.getUint16(6, true) * header.getUint16(8, true);
    if (!pixels || pixels > 16777216) throw Error('Preview too large');
    const frame = await createImageBitmap(image);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1920 / Math.max(frame.width, frame.height));
      canvas.width = Math.max(1, Math.round(frame.width * scale));
      canvas.height = Math.max(1, Math.round(frame.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx || signal.aborted) throw Error('Cannot prepare preview');
      ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        blob => blob && blob.size <= 8 * 1024 * 1024 ? resolve(blob) : reject(Error('Cannot prepare preview')), 'image/png'));
    } finally { frame.close(); }
  }
  if (!image || !/^image\/(png|jpeg|webp)$/.test(image.type)) throw Error('Unsupported image');
  return image;
}
