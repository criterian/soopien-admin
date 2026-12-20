'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rewritePersonBio } from '../actions';

const STATUS: Record<string, string> = {
  written: 'Written',
  no_source: 'No source — no Wikipedia or TMDB text was found',
  declined: 'Declined — the source was too thin',
  other_person: 'Declined — the source was about someone else',
};

/** The generated bio's state and meta description, with a button to write it again. */
export function PersonBioPanel(props: {
  id: string;
  status: string | null;
  seoDescription: string | null;
  generatedAt: string | null;
  model: string | null;
  wikidataId: string | null;
  tmdbPersonId: number | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, margin: 0 }}>Generated bio</h2>
        <button
          type="button"
          className="btn sm"
          style={{ marginLeft: 'auto' }}
          disabled={pending}
          title="Claude rewrites the Turkish bio from Wikipedia / TMDB. Replaces the bio field."
          onClick={() => {
            setNote(null);
            start(async () => {
              const res = await rewritePersonBio(props.id);
              if (res.error) setNote(res.error);
              else if (res.reason) setNote(STATUS[res.reason] ?? res.reason);
              router.refresh();
            });
          }}
        >
          {pending ? 'Writing…' : props.status === 'written' ? 'Rewrite' : 'Write'}
        </button>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 4 }}>Meta description</div>
      <p style={{ fontSize: 13, margin: '0 0 10px', lineHeight: 1.5 }}>{props.seoDescription ?? <span className="muted">—</span>}</p>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 4 }}>Sources</div>
      <p style={{ fontSize: 13, margin: '0 0 8px', display: 'flex', gap: 10 }}>
        {props.wikidataId ? (
          <a href={`https://www.wikidata.org/wiki/${props.wikidataId}`} target="_blank" rel="noreferrer">
            Wikidata {props.wikidataId}
          </a>
        ) : null}
        {props.tmdbPersonId ? (
          <a href={`https://www.themoviedb.org/person/${props.tmdbPersonId}`} target="_blank" rel="noreferrer">
            TMDB {props.tmdbPersonId}
          </a>
        ) : null}
        {!props.wikidataId && !props.tmdbPersonId ? <span className="muted">—</span> : null}
      </p>
      <div className="muted" style={{ fontSize: 11.5 }}>
        {props.status
          ? `${STATUS[props.status] ?? props.status}${props.generatedAt ? ` · ${new Date(props.generatedAt).toLocaleString('en-GB')}` : ''}${
              props.model ? ` · ${props.model.replace(/^claude-/, '')}` : ''
            }`
          : 'Not tried yet.'}
      </div>
      {note && <p style={{ fontSize: 12.5, color: '#a33', marginTop: 8 }}>{note}</p>}
    </div>
  );
}
