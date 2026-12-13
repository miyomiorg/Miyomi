/** Only embed known YouTube hosts. Preserve the original URL for other video links. */
export function parseYouTubeId(value?: string): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const input = value.trim();
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    if (url.username || url.password || url.port) return null;
    const host = url.hostname.replace(/^www\./, '');
    const [, route, part] = url.pathname.split('/');
    let id: string | null = null;
    if (host === 'youtu.be') id = route;
    else if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      if (route === 'watch') id = url.searchParams.get('v');
      else if (['embed', 'shorts', 'live'].includes(route)) id = part;
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function getYouTubeEmbedUrl(id: string, autoplay = false): string {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0${autoplay ? '&autoplay=1' : ''}`;
}

export function getYouTubeThumbnail(id: string): string {
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

export function tutorialIssue(tutorials: readonly { type: string; url?: string; videoUrl?: string }[]) {
  for (const entry of tutorials) {
    const url = entry.url?.trim();
    if (!url) return 'Add a link or remove the empty tutorial.';
    if (entry.videoUrl?.trim() && !parseYouTubeId(entry.videoUrl)) {
      return 'Check the attached YouTube link or remove the video.';
    }
    if (entry.type === 'video' && !parseYouTubeId(url)) {
      try {
        const parsed = new URL(url);
        if (['https:', 'http:'].includes(parsed.protocol) &&
            !/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(parsed.hostname)) continue;
      } catch { /* Show the same message for incomplete links. */ }
      return 'Enter a YouTube video link or an external video URL.';
    }
  }
}
