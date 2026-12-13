import { useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { getYouTubeEmbedUrl, getYouTubeThumbnail } from '../utils/youtube';

export function YouTubeEmbed({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="tutorial-media">
      {playing ? (
        <iframe src={getYouTubeEmbedUrl(id, true)} title={title}
          allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" aria-label={`Play ${title}`} onClick={() => setPlaying(true)}>
          {!failed && <img src={getYouTubeThumbnail(id)} loading="lazy" alt="" onError={() => setFailed(true)} />}
          <span className="tutorial-play"><Play size={23} fill="currentColor" aria-hidden /></span>
        </button>
      )}
      <a className={playing ? "tutorial-open playing" : "tutorial-open"} href={`https://www.youtube.com/watch?v=${id}`}
        target="_blank" rel="noopener noreferrer" aria-label={`Open ${title} on YouTube`}>
        YouTube <ExternalLink size={13} aria-hidden />
      </a>
    </div>
  );
}
