import { ArrowRight, BookOpen, ExternalLink, Video } from 'lucide-react';
import type { AppTutorial } from '../types/data';
import { parseYouTubeId } from '../utils/youtube';
import { YouTubeEmbed } from './YouTubeEmbed';
import './ListingTutorials.css';

function linkUrl(value: string) {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (/^(?:guides|blog)\//i.test(url)) return '/' + url;
  return /^(?:https?:\/\/|\/(?![\/\\]))/i.test(url) ? url : null;
}

export function ListingTutorials({ tutorials }: { tutorials?: readonly AppTutorial[] }) {
  if (!Array.isArray(tutorials)) return null;
  const entries = tutorials.flatMap((item: AppTutorial) => {
    if (!item || typeof item.url !== 'string') return [];
    // Older listings still reference this removed guide alongside the install guide.
    const link = linkUrl(item.url);
    const url = link === '/guides/alt-repo' ? null : link;
    const standalone = parseYouTubeId(item.url);
    const video = standalone ?? parseYouTubeId(item.videoUrl);
    if (!standalone && !url) return [];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    return [{ item, title, url, video, standalone }];
  });
  if (!entries.length) return null;
  const videos = entries.filter(entry => entry.video);
  const links = entries.filter(entry => !entry.video);
  return (
    <section className="listing-tutorials" aria-label="Tutorials and guides">
      <h2>Tutorials &amp; Guides</h2>
      {!!videos.length && <div className="tutorial-videos">
        {videos.map(({ item, title: label, video, standalone, url }, index) => {
          const title = label || 'Video tutorial';
          return <article key={video + ':' + index} className="tutorial-card">
            <YouTubeEmbed id={video!} title={title} />
            <div className="tutorial-caption">
              <h3>{title}</h3>
              {typeof item.description === 'string' && item.description && <p>{item.description}</p>}
              {!standalone && url && <a href={url} target="_blank" rel="noopener noreferrer">
                <BookOpen size={16} aria-hidden /> {item.type === 'guide' ? 'Read the guide' : 'Read the article'}
                <ArrowRight size={16} aria-hidden />
              </a>}
            </div>
          </article>;
        })}
      </div>}
      {!!links.length && <div className="tutorial-links">
        {links.map(({ item, title, url }, index) => {
          const Icon = item.type === 'video' ? Video : BookOpen;
          const Arrow = item.type === 'guide' ? ArrowRight : ExternalLink;
          return <a key={index} href={url!} target="_blank" rel="noopener noreferrer">
            <span><Icon size={18} aria-hidden /></span>
            <div>
              <h3>{title || (item.type === 'video' ? 'Watch video' : 'Read guide')}</h3>
              {typeof item.description === 'string' && item.description && <p>{item.description}</p>}
            </div>
            <Arrow size={16} aria-hidden />
          </a>;
        })}
      </div>}
    </section>
  );
}
