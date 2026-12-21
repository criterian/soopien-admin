import Link from 'next/link';
import { loadFilmSuggestions } from './actions';
import { BookSuggestions } from './BookSuggestions';
import { FilmSuggestions } from './FilmSuggestions';

export const metadata = { title: 'Suggestions · Soopien Admin' };
export const dynamic = 'force-dynamic';

export default async function SuggestionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab === 'books' ? 'books' : 'films';
  // Films: the first visit of the day builds today's list (a few TMDB requests).
  // Books load in the browser: building their list takes up to a minute.
  const films = tab === 'films' ? await loadFilmSuggestions() : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Suggestions</h1>
          <div className="sub">
            {tab === 'films'
              ? 'Films we don’t have yet, from TMDB: popular first, then top rated, with a Turkish film in every fifth slot.'
              : 'Works we don’t have yet, from Wikidata: the most widely known first (by how many Wikipedias cover them), with a Turkish work in every fifth slot.'}{' '}
            Nothing is added until you say so; a rejected one is never suggested again.
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <Link href="/suggestions" className={`btn sm${tab === 'films' ? ' primary' : ''}`}>
          Films
        </Link>
        <Link href="/suggestions?tab=books" className={`btn sm${tab === 'books' ? ' primary' : ''}`}>
          Books
        </Link>
      </div>
      {tab === 'films' ? (
        <>
          {films?.error ? <div className="error-banner">{films.error}</div> : null}
          {films?.data ? <FilmSuggestions initial={films.data} /> : null}
        </>
      ) : (
        <BookSuggestions />
      )}
    </div>
  );
}
