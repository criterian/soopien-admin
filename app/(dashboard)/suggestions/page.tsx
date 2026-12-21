import { loadFilmSuggestions } from './actions';
import { FilmSuggestions } from './FilmSuggestions';

export const metadata = { title: 'Suggestions · Soopien Admin' };
export const dynamic = 'force-dynamic';

export default async function SuggestionsPage() {
  // The first visit of the day builds today's list (a few TMDB requests, no Claude).
  const { data, error } = await loadFilmSuggestions();

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Suggestions</h1>
          <div className="sub">
            Films we don&apos;t have yet, from TMDB: popular first, then top rated, with a Turkish film in every fifth slot.
            Nothing is added until you say so; a rejected film is never suggested again.
          </div>
        </div>
      </div>
      {error ? <div className="error-banner">{error}</div> : null}
      {data ? <FilmSuggestions initial={data} /> : null}
    </div>
  );
}
