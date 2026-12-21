'use server';

import { callAdminApi } from '@/lib/adminApi';
import { requireAdmin } from '@/lib/auth';

export type FilmSuggestion = {
  id: string;
  external_id: string;
  source: 'tmdb_popular' | 'tmdb_top_rated' | 'tmdb_popular_tr' | 'tmdb_top_rated_tr';
  title: string;
  original_title: string | null;
  year: number | null;
  poster_url: string | null;
  overview: string | null;
  language: string | null;
  vote_average: number | null;
  vote_count: number | null;
  batch_date: string;
  rank: number;
};

export type SuggestionsState = {
  pending: FilmSuggestion[];
  perDay: number;
  maxPerDay: number;
  built: number;
  buildError: string | null;
  addedToday: number;
  rejectedToday: number;
  addedTotal: number;
  copyBacklog: number;
};

export async function loadFilmSuggestions(): Promise<{ data?: SuggestionsState; error?: string }> {
  await requireAdmin();
  const r = await callAdminApi<SuggestionsState>('/admin/film-suggestions');
  return r.ok ? { data: r.data } : { error: r.error };
}

export async function addFilmSuggestionsBatch(ids: string[]) {
  await requireAdmin();
  const r = await callAdminApi<{ added: { id: string; filmId: string; title: string }[]; failed: { id: string; title: string; reason: string }[] }>(
    '/admin/film-suggestions/decide',
    { method: 'POST', body: { ids: ids.slice(0, 10), action: 'add' } },
  );
  return r.ok ? r.data : { error: r.error };
}

export async function rejectFilmSuggestions(ids: string[]) {
  await requireAdmin();
  const r = await callAdminApi<{ rejected: number }>('/admin/film-suggestions/decide', { method: 'POST', body: { ids, action: 'reject' } });
  return r.ok ? r.data : { error: r.error };
}

export async function moreFilmSuggestions(count: number) {
  await requireAdmin();
  const r = await callAdminApi<{ built: number }>('/admin/film-suggestions/more', { method: 'POST', body: { count } });
  return r.ok ? r.data : { error: r.error };
}

export async function saveFilmSuggestionsPerDay(perDay: number) {
  await requireAdmin();
  const r = await callAdminApi<{ perDay: number }>('/admin/film-suggestions/settings', { method: 'POST', body: { perDay } });
  return r.ok ? r.data : { error: r.error };
}

// ── Books ────────────────────────────────────────────────────────────────────

export type BookEdition = {
  isbn: string;
  title: string;
  author: string | null;
  publisher: string | null;
  pageCount: number | null;
  year: number | null;
  coverUrl: string | null;
  source: 'google' | 'openlibrary';
};

export type BookSuggestion = {
  id: string;
  external_id: string;
  source: 'wd_world' | 'wd_turkish';
  title: string;
  original_title: string | null;
  author: string | null;
  year: number | null;
  poster_url: string | null;
  sitelinks: number | null;
  edition: BookEdition | null;
  batch_date: string;
  rank: number;
};

export type BookSuggestionsState = {
  pending: BookSuggestion[];
  perDay: number;
  maxPerDay: number;
  built: number;
  buildError: string | null;
  addedToday: number;
  rejectedToday: number;
  addedTotal: number;
};

export async function loadBookSuggestions(): Promise<{ data?: BookSuggestionsState; error?: string }> {
  await requireAdmin();
  const r = await callAdminApi<BookSuggestionsState>('/admin/book-suggestions');
  return r.ok ? { data: r.data } : { error: r.error };
}

/** Mark a suggestion done once its book is in the catalog (createBook in books/actions). */
export async function markBookSuggestionAdded(id: string, bookId: string) {
  await requireAdmin();
  const r = await callAdminApi<{ ok: boolean }>(`/admin/book-suggestions/${encodeURIComponent(id)}/added`, {
    method: 'POST',
    body: { bookId },
  });
  return r.ok ? r.data : { error: r.error };
}

export async function rejectBookSuggestions(ids: string[]) {
  await requireAdmin();
  const r = await callAdminApi<{ rejected: number }>('/admin/book-suggestions/reject', { method: 'POST', body: { ids } });
  return r.ok ? r.data : { error: r.error };
}

export async function moreBookSuggestions(count: number) {
  await requireAdmin();
  const r = await callAdminApi<{ built: number }>('/admin/book-suggestions/more', { method: 'POST', body: { count } });
  return r.ok ? r.data : { error: r.error };
}

export async function saveBookSuggestionsPerDay(perDay: number) {
  await requireAdmin();
  const r = await callAdminApi<{ perDay: number }>('/admin/book-suggestions/settings', { method: 'POST', body: { perDay } });
  return r.ok ? r.data : { error: r.error };
}
