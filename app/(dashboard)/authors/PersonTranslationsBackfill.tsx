'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FILM_LOCALES, FILM_LOCALE_NAMES } from '../films/locales';
import { backfillPersonTranslationsBatch } from './actions';
import type { PersonTranslationTotals } from './data';

/**
 * Person pages in the other app languages (author_translations): Claude translates
 * each written Turkish bio, ten people a batch, one language at a time; "All" goes
 * through them in order. Keep the tab open; Start again resumes.
 */
export function PersonTranslationsBackfill({ totals }: { totals: PersonTranslationTotals | null }) {
  const router = useRouter();
  const [locale, setLocale] = useState<string>('all');
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; name: string; reason: string; locale: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function runOne(loc: string): Promise<boolean> {
    let done = 0;
    for (;;) {
      const r = await backfillPersonTranslationsBatch(loc);
      if (r.error) {
        setError(r.error);
        return false;
      }
      done += r.updated ?? 0;
      setFailed((f) => [...f, ...(r.failed ?? []).map((x) => ({ ...x, locale: loc }))]);
      setStatus(`${FILM_LOCALE_NAMES[loc as keyof typeof FILM_LOCALE_NAMES]}: ${done} translated · ${r.remaining ?? 0} left`);
      if (r.stopped) {
        setError(`Claude request failed, stopped: ${r.stopped}. Press Start to resume.`);
        return false;
      }
      if (stop.current) return false;
      if (!r.processed || !r.remaining) return true;
    }
  }

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    try {
      for (const loc of locale === 'all' ? FILM_LOCALES : [locale]) {
        if (!(await runOne(loc))) break;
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
          <strong>Person pages in other languages</strong>
          <span className="muted"> — Claude translates each Turkish bio, with the name and titles as that language knows them.</span>
        </span>
        <select value={locale} onChange={(e) => setLocale(e.target.value)} disabled={running} style={{ marginLeft: 'auto' }} className="input">
          <option value="all">All languages</option>
          {FILM_LOCALES.map((l) => (
            <option key={l} value={l}>
              {FILM_LOCALE_NAMES[l]}
            </option>
          ))}
        </select>
        {running ? (
          <button type="button" className="btn sm" onClick={() => (stop.current = true)}>
            Stop after this batch
          </button>
        ) : (
          <button type="button" className="btn sm primary" onClick={run}>
            Start
          </button>
        )}
      </div>
      {totals ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {FILM_LOCALES.map((l) => {
            const c = totals.locales[l] ?? { done: 0, remaining: totals.total };
            return (
              <span key={l} className="chip" title={`${c.done} translated, ${c.remaining} to do (new or older than the Turkish bio)`}>
                {l.toUpperCase()} {c.done}/{totals.total}
              </span>
            );
          })}
        </div>
      ) : (
        <div className="muted" style={{ marginTop: 8 }}>Progress unavailable (the API could not be reached).</div>
      )}
      {(running || status) && (
        <div className="muted" style={{ marginTop: 8 }}>
          {running ? 'Working… ' : ''}
          {status}
        </div>
      )}
      {failed.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted">Not translated ({failed.length})</summary>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {failed.map((f) => (
              <li key={`${f.locale}-${f.id}`}>
                {f.locale.toUpperCase()} · <a href={`/authors/${f.id}`}>{f.name}</a> <span className="muted">({f.reason})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p style={{ color: '#a33', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
