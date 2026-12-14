'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createBook, extractBookFromUrl, type BookDraft } from './actions';

type Extras = Pick<BookDraft, 'publisher' | 'pageCount' | 'language' | 'synopsis' | 'coverUrl' | 'source' | 'note'>;

const SOURCE_LABEL: Record<BookDraft['source'], string> = {
  page: 'from the page',
  dr: 'from D&R, by ISBN',
  dr_match: 'from D&R, matched by title — check the edition',
  catalog: 'from Google Books / Open Library, by ISBN',
  ai: 'read by AI — check every field',
  partial: 'partial — fill in the rest',
};

/**
 * Add a book to the shared catalog.
 *
 * ISBN first, deliberately. Given one, the catalogs return the cover, synopsis,
 * subjects, page count, language and the Open Library work key — everything the
 * discovery index needs. Typed by hand, a book usually arrives as a title and an
 * author, which is close to nothing to search against: a book with no synopsis
 * and no subjects indexes as three lines and never surfaces for anything except
 * its own title.
 *
 * A bookshop link fills the form instead (extractBookFromUrl): the page's own book
 * data when it has some, the ISBN in an Amazon URL, otherwise Claude Haiku reading
 * the page. Nothing is saved until "Add to catalog".
 */
export function NewBookForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [isbn, setIsbn] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [link, setLink] = useState('');
  const [extras, setExtras] = useState<Extras | null>(null);
  const [fetching, startFetch] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function submit() {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await createBook({
        title: title.trim(),
        author: author.trim(),
        isbn: isbn.trim(),
        publisher: extras?.publisher,
        pageCount: extras?.pageCount,
        language: extras?.language,
        synopsis: extras?.synopsis,
        coverFrontUrl: extras?.coverUrl,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      if (res.existed) {
        setNotice('That ISBN is already in the catalog — opening it.');
      }
      setIsbn('');
      setTitle('');
      setAuthor('');
      setLink('');
      setExtras(null);
      if (res.bookId) router.push(`/books/${res.bookId}`);
      else router.refresh();
    });
  }

  function fetchFromLink() {
    setError(null);
    setNotice(null);
    // A new link replaces the last one's draft, even if this fetch fails.
    setIsbn('');
    setTitle('');
    setAuthor('');
    setExtras(null);
    startFetch(async () => {
      const res = await extractBookFromUrl(link);
      if (res.error || !res.draft) {
        setError(res.error ?? 'Nothing came back.');
        return;
      }
      const d = res.draft;
      setTitle(d.title);
      setAuthor(d.author ?? '');
      setIsbn(d.isbn ?? '');
      setExtras({
        publisher: d.publisher,
        pageCount: d.pageCount,
        language: d.language,
        synopsis: d.synopsis,
        coverUrl: d.coverUrl,
        source: d.source,
        note: d.note,
      });
    });
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
        New book
      </button>
    );
  }

  return (
    <div className="card" style={{ padding: 18, marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ fontSize: 15, margin: 0 }}>New book</h2>
        <button
          type="button"
          className="btn-ghost"
          style={{ marginLeft: 'auto', fontSize: 12 }}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && link.trim() && !fetching) fetchFromLink();
          }}
          placeholder="Paste a bookshop link — Kitapyurdu, D&R, İdefix, Amazon…"
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className="btn"
          disabled={fetching || !link.trim()}
          onClick={fetchFromLink}
        >
          {fetching ? 'Reading…' : 'Fetch details'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 10 }}>
        <div>
          <label style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>ISBN</label>
          <input
            value={isbn}
            onChange={(e) => setIsbn(e.target.value)}
            placeholder="9789750718533"
            inputMode="numeric"
            style={{ width: '100%' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>
            Title <span style={{ color: '#a33' }}>*</span>
          </label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: '100%' }} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>Author</label>
          <input value={author} onChange={(e) => setAuthor(e.target.value)} style={{ width: '100%' }} />
        </div>
      </div>

      {extras && (
        <div
          style={{
            display: 'flex',
            gap: 12,
            padding: 10,
            marginBottom: 12,
            border: '1px solid rgba(0,0,0,0.08)',
            borderRadius: 8,
            fontSize: 12.5,
          }}
        >
          {extras.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={extras.coverUrl}
              alt=""
              style={{ width: 54, height: 80, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }}
            />
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="muted" style={{ fontSize: 11.5, marginBottom: 4 }}>
              {SOURCE_LABEL[extras.source]}
            </div>
            <div>
              {[extras.publisher, extras.pageCount && `${extras.pageCount} pages`, extras.language?.toUpperCase()]
                .filter(Boolean)
                .join(' · ') || '—'}
            </div>
            {extras.note && (
              <div style={{ color: '#8a5a00', marginTop: 4 }}>{extras.note}</div>
            )}
            {extras.synopsis && (
              <p className="muted" style={{ margin: '4px 0 0', lineHeight: 1.5 }}>
                {extras.synopsis.length > 280 ? `${extras.synopsis.slice(0, 280)}…` : extras.synopsis}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 12, alignSelf: 'flex-start' }}
            onClick={() => setExtras(null)}
            title="Drop the cover, publisher, pages and synopsis from the link; keep the fields above"
          >
            Clear
          </button>
        </div>
      )}

      <p className="muted" style={{ fontSize: 11.5, marginBottom: 12, lineHeight: 1.55 }}>
        With an ISBN the cover, synopsis, subjects, language and page count are fetched
        automatically — and those are what discovery searches. Without one, only what you type is
        stored, so add the ISBN whenever you have it.
      </p>

      <button
        type="button"
        className="btn btn-primary"
        disabled={pending || !title.trim()}
        onClick={submit}
      >
        {pending ? 'Adding…' : 'Add to catalog'}
      </button>

      {error && <p style={{ fontSize: 12.5, color: '#a33', marginTop: 10 }}>{error}</p>}
      {notice && !error && (
        <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
          {notice}
        </p>
      )}
    </div>
  );
}
