'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { backfillPersonBiosBatch, type PersonBioTotals } from './actions';

const REASONS: Record<string, string> = {
  no_source: 'no Wikipedia or TMDB text',
  other_person: 'source was about someone else',
  declined: 'source too thin',
};

/**
 * Turkish bios for the people the web indexes (writers, directors), nine at a time.
 * Claude writes only from Wikipedia / TMDB text; anyone without a source is skipped
 * and keeps no bio. Keep the tab open while it runs; Start again resumes.
 */
export function PersonBioBackfill({ initial }: { initial: PersonBioTotals & { remaining: number } }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [totals, setTotals] = useState(initial);
  const [failed, setFailed] = useState<{ id: string; name: string; reason: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    try {
      for (;;) {
        const r = await backfillPersonBiosBatch();
        if (r.error) {
          setError(r.error);
          break;
        }
        if (r.totals) setTotals({ ...r.totals, remaining: r.remaining ?? 0 });
        setFailed((f) => [...f, ...(r.failed ?? [])]);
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
          <strong>Bios for writers and directors</strong>
          <span className="muted">
            {' '}
            — Claude writes a Turkish bio and meta description from Wikipedia and TMDB. People with no source get none.
          </span>
        </span>
        {running ? (
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => (stop.current = true)}>
            Stop after this batch
          </button>
        ) : (
          <button type="button" className="btn sm primary" style={{ marginLeft: 'auto' }} onClick={run} disabled={totals.remaining === 0}>
            {totals.remaining === 0 ? 'Done' : 'Start'}
          </button>
        )}
      </div>
      <div className="muted" style={{ marginTop: 8 }}>
        {running ? 'Working… ' : ''}
        {totals.written} written · {totals.no_source} no source · {totals.declined + totals.other_person} declined · {totals.remaining} left
        {' '}of {totals.total}
      </div>
      {failed.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted">Skipped this run ({failed.length})</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {failed.map((f) => (
              <li key={f.id}>
                <a href={`/authors/${f.id}`}>{f.name}</a> <span className="muted">({REASONS[f.reason] ?? f.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p style={{ color: '#a33', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
