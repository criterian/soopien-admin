'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rewriteBookSeo } from '../actions';

/**
 * What search engines see for this book: the meta description and genres the API
 * wrote (lib/book-seo.ts), and a button to write them again — for books added
 * before this existed, or after fixing the title or author by hand.
 */
export function SeoPanel(props: {
  bookId: string;
  seoDescription: string | null;
  subjects: string[] | null;
  generatedAt: string | null;
  model: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
        <h2 style={{ fontSize: 15, margin: 0 }}>Search copy</h2>
        <button
          type="button"
          className="btn sm"
          style={{ marginLeft: 'auto' }}
          disabled={pending}
          onClick={() => {
            setError(null);
            start(async () => {
              const res = await rewriteBookSeo(props.bookId);
              if (res.error) setError(res.error);
              else router.refresh();
            });
          }}
          title="Claude rewrites the synopsis, meta description and genres from what the book has now"
        >
          {pending ? 'Writing…' : props.generatedAt ? 'Rewrite' : 'Write'}
        </button>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 4 }}>Meta description</div>
      <p style={{ fontSize: 13, margin: '0 0 10px', lineHeight: 1.5 }}>
        {props.seoDescription ?? <span className="muted">— (the synopsis is used)</span>}
      </p>
      <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 4 }}>Genres</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {props.subjects?.length ? (
          props.subjects.map((s) => (
            <span key={s} className="chip">
              {s}
            </span>
          ))
        ) : (
          <span className="muted" style={{ fontSize: 13 }}>
            None
          </span>
        )}
      </div>
      <div className="muted" style={{ fontSize: 11.5 }}>
        {props.generatedAt
          ? `Written ${new Date(props.generatedAt).toLocaleString('en-GB')}${props.model ? ` by ${modelName(props.model)}` : ''}`
          : 'Not written yet — this book keeps the shop or catalog text.'}
      </div>
      {error && <p style={{ fontSize: 12.5, color: '#a33', marginTop: 8 }}>{error}</p>}
    </div>
  );
}

/** "claude-haiku-5-5 → claude-sonnet-5-5" → "Haiku 5.5 → Sonnet 5.5" */
function modelName(model: string): string {
  return model
    .split('→')
    .map((m) =>
      m
        .trim()
        .replace(/^claude-/, '')
        .replace(/^([a-z]+)-(\d+)(?:-(\d+))?$/, (_, name: string, major: string, minor?: string) =>
          `${name[0]!.toUpperCase()}${name.slice(1)} ${major}${minor ? `.${minor}` : ''}`,
        ),
    )
    .join(' → ');
}
