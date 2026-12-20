import { useEffect, useId, useState } from 'react';
import { ApiError } from '@/services/api/http';
import { CircleHelp, Star } from 'lucide-react';
import { cachedCounts, ratingsApi, type Rating, type RatingTarget } from '@/services/api/ratings';
import './CommunityRating.css';

const labels = ['Positive', 'Mixed', 'Negative'];

function Summary({ counts }: Pick<Rating, 'counts'>) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  const points = counts.reduce((sum, n, i) => sum + n * (i + 1), 0);
  const groups = [counts[3] + counts[4], counts[2], counts[0] + counts[1]];
  const verdict = groups[0] * 10 >= total * 7 ? 0 : groups[2] * 10 >= total * 7 ? 2 : 1;

  return <>
    <div className="cr-line">
      <h2>Community Rating</h2>
      {total >= 10 && <strong data-tone={verdict}>{labels[verdict]}</strong>}
    </div>
    {total === 0 ? <p className="cr-empty">No ratings yet</p> : (
      <div className="cr-summary">
        <div className="cr-average">
          <b><Star size={17} fill="currentColor" aria-hidden />{(points / total).toFixed(1)} / 5</b>
          {total.toLocaleString()} {total === 1 ? 'rating' : 'ratings'}
          <details>
            <summary aria-label="How ratings are grouped" title="How ratings are grouped"><CircleHelp size={17} aria-hidden /></summary>
            <p>4–5 stars count as positive, 3 as mixed and 1–2 as negative.
              {' '}After 10 ratings, 70% must agree for a positive or negative label. Otherwise it’s mixed.</p>
          </details>
        </div>
        <div className="cr-bar" aria-hidden>
          {groups.map((n, i) => n > 0 && <span key={i} data-tone={i} style={{ flex: n }} />)}
        </div>
        <div className="cr-breakdown">
          {groups.map((n, i) => <span key={i} data-tone={i}>{labels[i]} <strong>{n.toLocaleString()}</strong></span>)}
        </div>
      </div>
    )}
  </>;
}

function RatingPanel({ type, id }: RatingTarget) {
  const name = useId();
  const [preview] = useState(() => cachedCounts({ type, id }));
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
      {preview ? <Summary counts={preview} /> : (
        <>
          <h2>Community Rating</h2>
          <div aria-hidden="true" className="cr-placeholder" />
        </>
      )}
      <div role="status" className="cr-line cr-wait">
        {failed ? <>Couldn’t load ratings.
          <button type="button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Retry</button>
        </> : <span className="sr-only">Loading ratings…</span>}
        {!failed && <div className="cr-stars" aria-hidden>
          {[1, 2, 3, 4, 5].map(n => <Star key={n} size={23} strokeWidth={1.5} />)}
        </div>}
      </div>
    </section>
  );

  const score = pending ?? rating.mine;
  const undoScore = previous ?? 0;
  async function save(next: number, undo = false) {
    if (pending !== null) return;
    setPending(next);
    setMessage('Saving…');
    try {
      const result = await ratingsApi.set({ type, id }, next);
      setPrevious(undo ? null : rating.mine);
      setRating(result);
      setMessage(!next ? 'Rating removed' : undo ? 'Rating restored' : 'Rating saved');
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
        <div className="cr-personal">
          <span>{score ? `You · ${score}/5` : 'Rate it'}</span>
          {rating.mine > 0 && (
            <button type="button" disabled={pending !== null}
              aria-label={undoScore ? "Undo change and restore " + undoScore + " out of 5" : "Undo rating"}
              onClick={() => save(undoScore, true)}>Undo</button>
          )}
        </div>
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
      <div role="status" className="cr-feedback">{message}</div>
    </section>
  );
}

export function CommunityRating(props: RatingTarget) {
  // Keep pending writes and undo history scoped to this listing.
  return <RatingPanel key={`${props.type}:${props.id}`} {...props} />;
}
