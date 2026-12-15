import { useId, useLayoutEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Check, ChevronDown, ChevronRight, GitFork } from 'lucide-react';
import { ListingTags, visibleTags, type TagProps } from './ListingTags';

interface ListingAboutProps extends TagProps {
  name: string;
  description?: string;
  highlights?: string[];
  forkOf?: string;
  upstreamUrl?: string;
}

function Overview({ name, description }: { name: string; description: string }) {
  const id = useId();
  const content = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const collapsed = overflows && !expanded;

  useLayoutEffect(() => {
    const node = content.current;
    if (!node) return;
    // Measure the uncut Markdown, including lists, images and late font changes.
    const measure = () => {
      const line = parseFloat(getComputedStyle(node).lineHeight);
      setOverflows(node.offsetHeight > 4 * line + 1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    // Clipped links must not be reachable by tabbing into the hidden text.
    content.current?.toggleAttribute('inert', collapsed);
  }, [collapsed]);

  return (
    <div className="v5-overview" data-collapsed={collapsed}>
      <div className="v5-excerpt">
        <div id={id} ref={content} className="theme-prose prose max-w-none">
          <ReactMarkdown>{description}</ReactMarkdown>
        </div>
      </div>
      {overflows && (
        <button type="button" className="v5-disclosure"
          aria-expanded={expanded} aria-controls={id}
          aria-label={(expanded ? 'Collapse' : 'Expand') + ' overview of ' + name}
          onClick={event => {
            const toggle = event.currentTarget;
            setExpanded(!expanded);
            if (expanded) requestAnimationFrame(() => toggle.scrollIntoView({ block: 'nearest' }));
          }}>
          <ChevronDown size={22} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function ListingAbout({ name, description, highlights, forkOf, upstreamUrl, ...tagProps }: ListingAboutProps) {
  const labels = visibleTags(tagProps);
  const ForkRow = upstreamUrl ? 'a' : 'div';
  const items = Array.isArray(highlights)
    ? highlights.filter(x => typeof x === 'string' && x.trim()).slice(0, 3)
    : [];
  if (!description?.trim() && !items.length && !labels.length && !forkOf) return null;
  return (
    <section className="v5-about">
      <h2>About {name}</h2>
      <ListingTags key={name} labels={labels} />
      {description?.trim() && <Overview key={description} name={name} description={description} />}
      {!!items.length && (
        <ul aria-label="Feature highlights">
          {items.map((label, index) => <li key={index}><Check size={16} aria-hidden />{label}</li>)}
        </ul>
      )}
      {forkOf && (
        <ForkRow className="v5-fork" href={upstreamUrl || undefined}>
          <GitFork size={17} aria-hidden />
          <span>Fork of {forkOf}</span>
          {upstreamUrl && <ChevronRight className="v5-fork-arrow" size={18} aria-hidden />}
        </ForkRow>
      )}
    </section>
  );
}
