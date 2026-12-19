'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createBook, extractBookFromUrl, type BookDraft } from './actions';

type Extras = Pick<BookDraft, 'publisher' | 'pageCount' | 'language' | 'synopsis' | 'coverUrl' | 'source' | 'note'>;

/** A book saved in this sitting, newest first; kept for the tab's lifetime. */
type Added = { id: string; title: string; author: string; coverUrl: string | null; existed: boolean };

const OPEN_KEY = 'newBook.open';
const ADDED_KEY = 'newBook.added';
const looksLikeUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

const SOURCE_LABEL: Record<BookDraft['source'], string> = {
  page: 'from the page',
  dr: 'from D&R, by ISBN',
  dr_match: 'from D&R, matched by title — check the edition',
  bn: 'from Barnes & Noble, by ISBN',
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
 * the page. Nothing is saved until "Add".
 *
 * Built for adding books one after another: pasting a link fetches it, the Add
 * button takes focus once details arrive (so Enter saves), ⌘/Ctrl+Enter saves
 * from anywhere in the form, and saving clears the form and puts the cursor
 * back in the link field instead of leaving the page. What was added this
 * sitting is listed underneath, and the form stays open across visits to a
 * book page and back (sessionStorage).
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
  const [added, setAdded] = useState<Added[]>([]);
  const linkRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // Restore the open form and this sitting's list after visiting a book and coming back.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(OPEN_KEY) === '1') setOpen(true);
      const saved = JSON.parse(sessionStorage.getItem(ADDED_KEY) ?? '[]');
      if (Array.isArray(saved)) setAdded(saved as Added[]);
    } catch {
      /* storage unavailable — start fresh */
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, open ? '1' : '0');
    } catch {}
    if (open) linkRef.current?.focus();
  }, [open]);
  useEffect(() => {
    try {
      sessionStorage.setItem(ADDED_KEY, JSON.stringify(added.slice(0, 50)));
    } catch {}
  }, [added]);

  function reset() {
    setIsbn('');
    setTitle('');
    setAuthor('');
    setLink('');
    setExtras(null);
  }

  /** Save; then either clear for the next book (default) or open the one just added. */
  function submit(then: 'next' | 'open' = 'next') {
    if (pending || !title.trim()) return;
    setError(null);
    setNotice(null);
    const draft = { title: title.trim(), author: author.trim(), coverUrl: extras?.coverUrl ?? null };
    start(async () => {
      const res = await createBook({
        title: draft.title,
        author: draft.author,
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
      reset();
      if (res.bookId) {
        const entry: Added = { id: res.bookId, ...draft, existed: !!res.existed };
        setAdded((list) => [entry, ...list.filter((b) => b.id !== entry.id)]);
        setNotice(res.existed ? `“${draft.title}” was already in the catalog — nothing new saved.` : null);
        if (then === 'open') {
          router.push(`/books/${res.bookId}`);
          return;
        }
      }
      router.refresh();
      linkRef.current?.focus();
    });
  }

  function fetchFromLink(url: string = link) {
    if (!url.trim() || fetching) return;
    setError(null);
    setNotice(null);
    // A new link replaces the last one's draft, even if this fetch fails.
    setIsbn('');
    setTitle('');
    setAuthor('');
    setExtras(null);
    startFetch(async () => {
      const res = await extractBookFromUrl(url);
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
      // Details are in: Enter now saves. (Focus waits a tick for the button to enable.)
      if (d.title) setTimeout(() => addRef.current?.focus(), 0);
    });
  }

  if (!open) {
    return (
      <button type="button" className="btn primary" onClick={() => setOpen(true)} style={{ marginBottom: 20 }}>
        New book
      </button>
    );
  }

  return (
    <div
      className="card"
      style={{ padding: 18, marginBottom: 20 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          submit('next');
        }
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ fontSize: 15, margin: 0 }}>New book</h2>
        <button
          type="button"
          className="btn-ghost"
          style={{ marginLeft: 'auto', fontSize: 12 }}
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          Close
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input
          ref={linkRef}
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onPaste={(e) => {
            // Pasting a link into an empty field fetches it straight away.
            const pasted = e.clipboardData.getData('text').trim();
            if (!link.trim() && looksLikeUrl(pasted)) {
              e.preventDefault();
              setLink(pasted);
              fetchFromLink(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) fetchFromLink();
          }}
          placeholder="Paste a bookshop link — Kitapyurdu, D&R, İdefix, Amazon…"
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className="btn"
          disabled={fetching || !link.trim()}
          onClick={() => fetchFromLink()}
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
        stored, so add the ISBN whenever you have it. After saving, Claude rewrites the synopsis
        in its own words (shop blurbs are duplicate content), adds a meta description and genres,
        and checks the language — it takes a few seconds and shows on the book's page.
      </p>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          ref={addRef}
          type="button"
          className="btn primary"
          disabled={pending || !title.trim()}
          onClick={() => submit('next')}
          title="Save and start the next book (⌘/Ctrl+Enter)"
        >
          {pending ? 'Adding…' : 'Add & next'}
        </button>
        <button
          type="button"
          className="btn"
          disabled={pending || !title.trim()}
          onClick={() => submit('open')}
          title="Save and open the book to edit covers, text and the rest"
        >
          Add & open
        </button>
        <span className="muted" style={{ fontSize: 11.5, marginLeft: 4 }}>
          ⌘/Ctrl+Enter adds · pasting a link fetches it
        </span>
      </div>

      {error && <p style={{ fontSize: 12.5, color: '#a33', marginTop: 10 }}>{error}</p>}
      {notice && !error && (
        <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
          {notice}
        </p>
      )}

      {added.length > 0 && (
        <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Added this session · {added.length}
            </span>
            <button
              type="button"
              className="btn sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => setAdded([])}
            >
              Clear list
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {added.map((b) => (
              <Link
                key={b.id}
                href={`/books/${b.id}`}
                style={{ display: 'flex', gap: 10, alignItems: 'center', color: 'var(--text)', fontSize: 13 }}
              >
                {b.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.coverUrl} alt="" style={{ width: 24, height: 36, objectFit: 'cover', borderRadius: 3, flexShrink: 0 }} />
                ) : (
                  <span style={{ width: 24, height: 36, borderRadius: 3, background: 'var(--chip)', flexShrink: 0 }} />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.title}
                  {b.author ? <span className="muted"> — {b.author}</span> : null}
                </span>
                {b.existed ? <span className="chip" style={{ marginLeft: 'auto' }}>already there</span> : null}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
