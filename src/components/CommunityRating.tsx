import { useEffect, useId, useState } from 'react';
import { ApiError } from '@/services/api/http';
import { ChevronDown, Star } from 'lucide-react';
import { ratingsApi, type Rating, type RatingTarget } from '@/services/api/ratings';
import './CommunityRating.css';

const labels = ['Positive', 'Mixed', 'Negative'];

function Summary({ counts }: Pick<Rating, 'counts'>) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const points = counts.reduce((sum, n, i) => sum + n * (i + 1), 0);
  const groups = [counts[3] + counts[4], counts[2], counts[0] + counts[1]];
  const verdict = groups[0] * 10 >= total * 7 ? 0 : groups[2] * 10 >= total * 7 ? 2 : 1;

  return <>
    <div className="cr-line">
      <h2>Community rating</h2>
      {total >= 10 && <strong data-tone={verdict}>{labels[verdict]}</strong>}
    </div>
    {total === 0 ? <p className="cr-empty">No ratings yet</p> : (
      <details>
        <summary>
          <b><Star size={17} fill="currentColor" aria-hidden />{(points / total).toFixed(1)} / 5</b>
          {total.toLocaleString()} {total === 1 ? 'rating' : 'ratings'}
          <ChevronDown aria-hidden size={18} />
        </summary>
        <div className="cr-bar" aria-hidden>
          {groups.map((n, i) => n > 0 && <span key={i} data-tone={i} style={{ flex: n }} />)}
        </div>
        <div className="cr-line">
          {groups.map((n, i) => <span key={i} data-tone={i}>{labels[i]} {n.toLocaleString()}</span>)}
        </div>
        <p>4–5 stars count as positive, 3 as mixed and 1–2 as negative.
          {' '}After 10 ratings, 70% must agree for a positive or negative label. Otherwise it’s mixed.</p>
      </details>
    )}
  </>;
}

function RatingPanel({ type, id }: RatingTarget) {
  const name = useId();
  const [rating, setRating] = useState<Rating | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [previous, setPrevious] = useState<number | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    ratingsApi.get({ type, id }).then(
      result => { if (active) setRating(result); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [type, id, attempt]);

  if (!rating) return (
    <section className="community-rating">
      <h2>Community rating</h2>
      <div role="status" className="cr-line">
        {failed ? <>Couldn’t load ratings.
          <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button>
        </> : 'Loading ratings…'}
      </div>
    </section>
  );

  const score = pending ?? rating.mine;
  async function save(next: number, undo = false) {
    if (pending !== null) return;
    setPending(next);
    setMessage('Saving…');
    try {
      const result = await ratingsApi.set({ type, id }, next);
      setPrevious(undo ? null : rating.mine);
      setRating(result);
      setMessage(undo ? 'Rating restored' : 'Rating saved');
    } catch (error) {
      setMessage(error instanceof ApiError && [401, 429].includes(error.status)
        ? error.message : 'Couldn’t save your rating. Try again.');
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="community-rating">
      <Summary counts={rating.counts} />
      <div className="cr-line">
        <span>{score ? `You · ${score}/5` : 'Rate it'}</span>
        <div className="cr-stars" role="radiogroup" aria-label="Your rating" aria-busy={pending !== null}>
          {[1, 2, 3, 4, 5].map(n => (
            <label key={n}>
              <input type="radio" name={name} value={n} checked={score === n}
                aria-label={`${n} out of 5 stars`} disabled={pending !== null}
                onChange={() => save(n)} />
              <Star aria-hidden size={23} strokeWidth={1.5} fill={n <= score ? 'currentColor' : 'none'} />
            </label>
          ))}
        </div>
      </div>
      <div role="status" className="cr-line">
        {message}
        {previous !== null && <button type="button" disabled={pending !== null}
          onClick={() => save(previous, true)}>Undo</button>}
      </div>
    </section>
  );
}

export function CommunityRating(props: RatingTarget) {
  // Keep pending writes and undo history scoped to this listing.
  return <RatingPanel key={`${props.type}:${props.id}`} {...props} />;
}
