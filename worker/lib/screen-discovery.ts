import { project } from '../../src/utils/extensionTracking.ts';

const raw = 'https://raw.githubusercontent.com/';
const limit = 256 * 1024;

// Only use image references inside this repository. Never request an arbitrary
// host, follow a redirect, execute markup, or pass on a query string.
export function readmeImages(repo: string, markdown: string) {
  const root = raw + repo + '/HEAD/';
  const urls = new Set<string>();
  const images = /<img\b[^>]{1,1500}>|!\[[^\]\n]{0,160}\]\([^\n)]{1,650}\)/gi;
  for (const [tag] of markdown.matchAll(images)) {
    const src = (tag.startsWith('!') ? /\]\(<?([^\s>)]+)/.exec(tag) : /\ssrc\s*=\s*["']([^"']+)/i.exec(tag))?.[1];
    if (!src || src.length > 512 || /[\\?#]/.test(src)) continue;
    const path = src.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\//i, raw + '$1/');
    let url: URL;
    try { url = new URL(path.replace(/^\/(?!\/)/, ''), root); } catch { continue; }
    if (!url.href.toLowerCase().startsWith((raw + repo + '/').toLowerCase()) ||
        !/\.(?:png|jpe?g|webp)$/i.test(url.pathname)) continue;
    const text = tag.replaceAll(repo, '').toLowerCase();
    if (/badge|logo|icon|banner|avatar|sponsor|donat|button|play.?store|app.?store|qr.?code/.test(text)) continue;
    if (!/screen|preview|library|reader|settings|browse|history|chapter|home|detail|discover|list|player|search|gallery|mockup/.test(text)) continue;
    urls.add(url.href);
    if (urls.size === 6) break;
  }
  return [...urls];
}

async function readme(repo: string) {
  const response = await fetch(raw + repo + '/HEAD/README.md', {
    redirect: 'manual', signal: AbortSignal.timeout(6000),
  });
  if (response.status === 404) { await response.body?.cancel(); return []; }
  if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('GitHub unavailable'); }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  try {
    while (bytes < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, limit - bytes), { stream: true });
      bytes += value.length;
    }
  } finally { await reader.cancel(); }
  return readmeImages(repo, text);
}

export async function discoverScreens(link: string) {
  const repo = project(link);
  if (!repo) return [];
  const urls = await readme(repo);
  if (urls.length) return urls;
  // Probe only conventional Fastlane filenames. Stop at the first gap.
  for (let i = 1; i <= 3; i++) {
    const url = raw + repo + '/HEAD/fastlane/metadata/android/en-US/images/phoneScreenshots/' + i + '.png';
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    if (res.status === 404) break;
    if (!res.ok) throw Error('GitHub unavailable');
    if (res.headers.get('content-type') !== 'image/png') break;
    if (Number(res.headers.get('content-length')) <= 8 * 1024 * 1024) urls.push(url);
  }
  return urls;
}
