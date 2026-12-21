import { project } from '../../src/utils/extensionTracking.ts';

const raw = 'https://raw.githubusercontent.com/';
const limit = 256 * 1024;

// GitHub-hosted attachments can only be previewed by a signed-in editor.
export function githubAttachment(url: string) {
  return /^https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(url) ||
    /^https:\/\/user-images\.githubusercontent\.com\/\d+\/[\w-]+\.(?:png|jpe?g|webp)$/i.test(url);
}

// Only use repository files and GitHub attachments linked by the README.
export function readmeImages(repo: string, markdown: string) {
  const root = raw + repo + '/HEAD/';
  const urls = new Set<string>();
  const images = /<img\b[^>]{1,1500}>|!?\[[^\]\n]{0,160}\]\([^\n)]{1,650}\)/gi;
  for (const [tag] of markdown.matchAll(images)) {
    const src = (tag.startsWith('<') ? /\ssrc\s*=\s*["']([^"']+)/i.exec(tag) : /\]\(<?([^\s>)]+)/.exec(tag))
      ?.[1]?.replace(/\?raw=true$/, '');
    if (!src || src.length > 512 || /[\\?#]/.test(src)) continue;
    const path = src.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\//i, raw + '$1/')
      .replace(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/assets\/\d+\/([0-9a-f-]+)$/i,
        'https://github.com/user-attachments/assets/$1');
    let url: URL;
    try { url = new URL(path.replace(/^\/(?!\/)/, ''), root); } catch { continue; }
    const attachment = githubAttachment(url.href);
    if (!attachment && (!url.href.toLowerCase().startsWith((raw + repo + '/').toLowerCase()) ||
        !/\.(?:png|jpe?g|webp|gif)$/i.test(url.pathname))) continue;
    const text = tag.replaceAll(repo, '').toLowerCase();
    if (/badge|logo|icon|banner|avatar|sponsor|donat|button|discord|removebg|qr.?code|contrib|download-|width=["']?\d{1,2}["']/.test(text)) continue;
    const screenshot = /screen|preview|library|reader|settings|browse|history|chapter|home|detail|discover|list|player|search|gallery|mockup|showcase|sample_|(?:play_store_|light|dark|mobile)\d/.test(text);
    const gallery = /alt=["'](?:image|profile|explore|onboard|tts)["']|!\[image\]|width=["']?(?:[2-9]\d\d|1\d{3})["']|width=["']?1[5-9]%/i.test(tag);
    if (!screenshot && !(attachment && gallery)) continue;
    if (/play.?store|app.?store/.test(text) && !/play_store_\d/.test(text)) continue;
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
  // Bound the fallback to four HEAD requests and stop once one layout matches.
  const folder = 'fastlane/metadata/android/en-US/images/phoneScreenshots/';
  async function probe(path: string) {
    const url = raw + repo + '/HEAD/' + path;
    const res = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
    if (res.status === 404) return false;
    if (!res.ok) throw Error('GitHub unavailable');
    if (!['image/png', 'image/jpeg'].includes(res.headers.get('content-type') ?? '')) return false;
    if (Number(res.headers.get('content-length')) <= 8 * 1024 * 1024) urls.push(url);
    return true;
  }
  for (const suffix of ['.png', '.jpg']) {
    if (!await probe(folder + '1' + suffix)) continue;
    if (await probe(folder + '2' + suffix)) await probe(folder + '3' + suffix);
    return urls;
  }
  await probe('.github/readme-images/screens.png');
  return urls;
}
