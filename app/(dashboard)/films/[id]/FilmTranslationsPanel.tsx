'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rewriteFilmTranslation } from '../actions';
import { FILM_LOCALES, FILM_LOCALE_NAMES } from '../locales';
import type { FilmTranslation } from '../data';

/** This film's title and copy in each other app language, with a rewrite per language. */
export function FilmTranslationsPanel(props: { filmId: string; translations: FilmTranslation[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byLocale = new Map(props.translations.map((t) => [t.locale, t]));

  return (
    <div className="card" style={{ padding: 18 }}>
      <h2 style={{ fontSize: 15, margin: '0 0 10px' }}>Other languages</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {FILM_LOCALES.map((l) => {
          const t = byLocale.get(l);
          return (
            <details key={l} style={{ fontSize: 13 }}>
              <summary style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                <span className="chip">{l.toUpperCase()}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t ? t.title : <span className="muted">Not written</span>}
                </span>
                {t && !t.synopsis ? <span className="muted">· empty</span> : null}
              </summary>
              <div style={{ padding: '8px 0 4px' }}>
                {t?.seo_description ? <p style={{ margin: '0 0 6px', lineHeight: 1.5 }}>{t.seo_description}</p> : null}
                {t?.synopsis ? (
                  <p className="muted" style={{ margin: '0 0 6px', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                    {t.synopsis}
                  </p>
                ) : null}
                {t?.genres.length ? <div className="muted" style={{ marginBottom: 6 }}>{t.genres.join(', ')}</div> : null}
                <button
                  type="button"
                  className="btn sm"
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    setBusy(l);
                    start(async () => {
                      const res = await rewriteFilmTranslation(props.filmId, l);
                      setBusy(null);
                      if (res.error) setError(`${FILM_LOCALE_NAMES[l]}: ${res.error}`);
                      else router.refresh();
                    });
                  }}
                >
                  {busy === l ? 'Writing…' : t ? 'Rewrite' : 'Write'}
                </button>
                {t?.model ? <span className="muted" style={{ marginLeft: 8, fontSize: 11.5 }}>{t.model.replace(/claude-/g, '')}</span> : null}
              </div>
            </details>
          );
        })}
      </div>
      {error && <p style={{ fontSize: 12.5, color: '#a33', marginTop: 8 }}>{error}</p>}
    </div>
  );
}
