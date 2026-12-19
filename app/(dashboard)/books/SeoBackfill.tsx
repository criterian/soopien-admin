'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { backfillBookSeoBatch } from './actions';

/**
 * Writes search copy for books added before it existed, ten at a time, until none
 * are left. Keep the tab open while it runs; stopping and starting again picks up
 * where it left off (the API works through books with no seo_generated_at).
 */
export function SeoBackfill() {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [failed, setFailed] = useState<{ id: string; title: string; reason: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    try {
      for (;;) {
        const r = await backfillBookSeoBatch();
        if (r.error) {
          setError(r.error);
          break;
        }
        setDone((n) => n + (r.updated ?? 0));
        setFailed((f) => [...f, ...(r.failed ?? [])]);
        setRemaining(r.remaining ?? 0);
        if (r.stopped) {
          setError(`Claude request failed, stopped: ${r.stopped}. Press Start to resume.`);
          break;
        }
        if (!r.processed || !r.remaining || stop.current) break;
      }
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  return (
    <div className="card" style={{ padding: 14, marginBottom: 20, fontSize: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span>
          <strong>Search copy for older books</strong>
          <span className="muted">
            {' '}
            — Claude rewrites the synopsis, meta description, genres and language of books that do not have it yet.
          </span>
        </span>
        {running ? (
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => (stop.current = true)}>
            Stop after this batch
          </button>
        ) : (
          <button type="button" className="btn sm primary" style={{ marginLeft: 'auto' }} onClick={run}>
            {remaining === 0 && !error ? 'Done' : 'Start'}
          </button>
        )}
      </div>
      {(running || remaining != null) && (
        <div className="muted" style={{ marginTop: 8 }}>
          {running ? 'Working… ' : ''}
          {done} written · {failed.length} skipped{remaining != null ? ` · ${remaining} left` : ''}
        </div>
      )}
      {failed.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted">Skipped books</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {failed.map((f) => (
              <li key={f.id}>
                <a href={`/books/${f.id}`}>{f.title}</a> <span className="muted">({f.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p style={{ color: '#a33', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
