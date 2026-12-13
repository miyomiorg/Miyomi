import { ListingTags, visibleTags, type TagProps } from './ListingTags';
import ReactMarkdown from 'react-markdown';
import { Check } from 'lucide-react';

interface ListingAboutProps extends TagProps {
  name: string;
  description?: string;
  highlights?: string[];
}

export function ListingAbout({ name, description, highlights, ...tagProps }: ListingAboutProps) {
  const labels = visibleTags(tagProps);
  const items = Array.isArray(highlights)
    ? highlights.filter(x => typeof x === 'string' && x.trim()).slice(0, 3)
    : [];
  // Only split after plain prose. Keep Markdown structures intact.
  const intro = description?.match(/^([\p{L}\p{N} ,.;:'()’/!–-]{80,350})\r?\n\s*\r?\n/u);
  if (!description?.trim() && !items.length && !labels.length) return null;
  return (
    <section className="v5-about">
      <h2>About {name}</h2>
      <ListingTags key={name} labels={labels} />
      {description && <div className="theme-prose prose max-w-none">
        {intro && description.length > 400 ? <>
          <p>{intro[1]}</p>
          <details>
            <summary>More about {name}</summary>
            <ReactMarkdown>{description.slice(intro[0].length)}</ReactMarkdown>
          </details>
        </> : <ReactMarkdown>{description}</ReactMarkdown>}
      </div>}
      {!!items.length && (
        <ul aria-label="Feature highlights">
          {items.map((label, index) => <li key={index}><Check size={16} aria-hidden />{label}</li>)}
        </ul>
      )}
    </section>
  );
}
