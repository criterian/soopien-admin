'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { backfillBookBlurbsBatch, type BlurbResult } from './actions';

const LABEL: Record<BlurbResult['status'], string> = {
  written: 'written',
  not_found: 'not on D&R',
  rejected: 'blurb did not match',
  error: 'error',
};

/**
 * Books with an ISBN but no synopsis: fetch the blurb from D&R, then Claude
 * rewrites it. Five at a time; keep the tab open while it runs.
 */
export function BlurbBackfill() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [results, setResults] = useState<BlurbResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setFinished(false);
    setError(null);
    setResults([]);
    let after: string | null = null;
    try {
      for (;;) {
        const r = await backfillBookBlurbsBatch(after);
        if (r.error) {
          setError(r.error);
          break;
        }
        setResults((all) => [...all, ...(r.results ?? [])]);
        if (r.stopped) {
          setError(`Claude request failed, stopped: ${r.stopped}. Press Start to resume.`);
          break;
        }
        if (!r.next) {
          setFinished(true);
          break;
        }
        if (stop.current) break;
        after = r.next;
      }
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  const count = (s: BlurbResult['status']) => results.filter((r) => r.status === s).length;
  const missed = results.filter((r) => r.status !== 'written');

  return (
    <div className="card" style={{ padding: 14, marginBottom: 20, fontSize: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span>
          <strong>Missing synopses</strong>
          <span className="muted">
            {' '}
            — for books with an ISBN and no synopsis, takes the blurb from D&amp;R and has Claude rewrite it.
          </span>
        </span>
        {running ? (
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => (stop.current = true)}>
            Stop after this batch
          </button>
        ) : (
          <button type="button" className="btn sm primary" style={{ marginLeft: 'auto' }} onClick={run}>
            {finished && !error ? 'Run again' : 'Start'}
          </button>
        )}
      </div>
      {(running || results.length > 0) && (
        <div className="muted" style={{ marginTop: 8 }}>
          {running ? 'Working… ' : finished ? 'Finished. ' : ''}
          {count('written')} written · {count('not_found')} not on D&amp;R · {count('rejected')} did not match
        </div>
      )}
      {missed.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted">Books still without a synopsis (add one by hand)</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {missed.map((f) => (
              <li key={f.id}>
                <a href={`/books/${f.id}`}>{f.title}</a>{' '}
                <span className="muted">({f.reason ? `${LABEL[f.status]}: ${f.reason}` : LABEL[f.status]})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p style={{ color: '#a33', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
