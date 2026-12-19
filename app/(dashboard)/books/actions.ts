'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callAdminApi } from '@/lib/adminApi';
import { requireAdmin } from '@/lib/auth';
import { resolveEntity } from '@/lib/catalog';
import { supabaseAdmin } from '@/lib/supabase/admin';

const COVERS_BUCKET = 'book-covers'; // public; matches apps/api lib/storage.ts

export type CoverSide = 'front' | 'back';
const coverCol = (side: CoverSide) => (side === 'front' ? 'cover_front_url' : 'cover_back_url');

export type BookPatch = {
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  edition: string | null;
  language: string | null;
  page_count: number | null;
  synopsis: string | null;
};

/**
 * Keep book_authors in step with the text author field. Only runs when the name
 * actually changed, so unrelated edits never touch a book's author links. The
 * name is resolved in the database (aliases and folded spellings included), and
 * the text takes the matched author's canonical name.
 */
async function syncAuthorLink(bookId: string, next: string | null, previous: string | null): Promise<void> {
  if ((next ?? '') === (previous ?? '')) return;
  await supabaseAdmin.from('book_authors').delete().eq('book_id', bookId).eq('role', 'author');
  if (!next) return;
  const author = await resolveEntity('author', next);
  if (!author) return;
  await supabaseAdmin
    .from('book_authors')
    .upsert({ book_id: bookId, author_id: author.id, role: 'author', position: 0 }, { onConflict: 'book_id,author_id,role' });
  if (author.name !== next) await supabaseAdmin.from('books').update({ author: author.name }).eq('id', bookId);
}

/**
 * Keep books.publisher_id in step with the text publisher field. The API resolves
 * this fill-only; here an admin's explicit edit is authoritative, so it re-points
 * (or clears) the FK — but only when the name actually changed. "Yapi Kredi" or
 * "YKY" lands on Yapı Kredi Yayınları, and the text follows.
 */
async function syncPublisherLink(bookId: string, next: string | null, previous: string | null): Promise<void> {
  if ((next ?? '') === (previous ?? '')) return;
  if (!next) {
    await supabaseAdmin.from('books').update({ publisher_id: null }).eq('id', bookId);
    return;
  }
  const publisher = await resolveEntity('publisher', next);
  if (!publisher) return;
  await supabaseAdmin.from('books').update({ publisher_id: publisher.id, publisher: publisher.name }).eq('id', bookId);
}

/** Edit catalog metadata for a book. Covers are managed separately (see below). */
export async function updateBook(id: string, patch: BookPatch) {
  await requireAdmin();
  if (!patch.title.trim()) return { error: 'Title is required.' };

  const { data } = await supabaseAdmin.from('books').select('author, publisher').eq('id', id).maybeSingle();
  const before = (data ?? null) as { author: string | null; publisher: string | null } | null;

  const { error } = await supabaseAdmin
    .from('books')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) {
    if (error.code === '23505') return { error: 'That ISBN already belongs to another book.' };
    return { error: error.message };
  }

  await syncAuthorLink(id, patch.author, before?.author ?? null);
  await syncPublisherLink(id, patch.publisher, before?.publisher ?? null);

  revalidatePath(`/books/${id}`);
  revalidatePath('/books');
  return { ok: true };
}

/** Upload a new cover image and point the book at it. */
export async function uploadCover(bookId: string, side: CoverSide, formData: FormData) {
  await requireAdmin();
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose an image first.' };
  if (!file.type.startsWith('image/')) return { error: 'That file is not an image.' };
  if (file.size > 8 * 1024 * 1024) return { error: 'Image must be under 8 MB.' };

  const ext = (file.name.split('.').pop() ?? 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${bookId}/${side}-${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: upErr } = await supabaseAdmin.storage
    .from(COVERS_BUCKET)
    .upload(path, buffer, { contentType: file.type, upsert: true });
  if (upErr) return { error: upErr.message };

  const url = supabaseAdmin.storage.from(COVERS_BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await supabaseAdmin
    .from('books')
    .update({ [coverCol(side)]: url, updated_at: new Date().toISOString() })
    .eq('id', bookId);
  if (error) return { error: error.message };

  revalidatePath(`/books/${bookId}`);
  revalidatePath('/books');
  return { ok: true };
}

/** Point a cover at an external URL, or clear it (null). */
export async function setCoverUrl(bookId: string, side: CoverSide, url: string | null) {
  await requireAdmin();
  const value = url?.trim() ? url.trim() : null;
  const { error } = await supabaseAdmin
    .from('books')
    .update({ [coverCol(side)]: value, updated_at: new Date().toISOString() })
    .eq('id', bookId);
  if (error) return { error: error.message };
  revalidatePath(`/books/${bookId}`);
  revalidatePath('/books');
  return { ok: true };
}

/** Delete a book. Its clips, library entries, and reviews cascade via FK. */
export async function deleteBook(id: string) {
  await requireAdmin();
  const { error } = await supabaseAdmin.from('books').delete().eq('id', id);
  if (error) return { error: error.message };
  revalidatePath('/books');
  redirect('/books');
}

// ── Book texts (Smart Discovery Phase 3, DISCOVERY.md §7) ───────────────────

export type TextLicense = 'public_domain' | 'licensed' | 'no_display';

/**
 * Import a full text for a book.
 *
 * Goes through the API rather than writing here: the API is what downloads the
 * file, stores it in the private R2 bucket and validates the format. Duplicating
 * any of that in the panel would mean two places deciding what is legal to
 * store.
 */
export async function importBookText(
  bookId: string,
  input: { url?: string; gutenbergId?: string; license: TextLicense },
) {
  await requireAdmin();

  const url = input.url?.trim();
  const gutenbergId = input.gutenbergId?.trim();
  if (!url && !gutenbergId) return { error: 'Enter a URL or a Project Gutenberg id' };
  if (gutenbergId && !/^\d+$/.test(gutenbergId)) return { error: 'Gutenberg id must be a number' };

  const res = await callAdminApi('/admin/texts/import', {
    method: 'POST',
    body: {
      bookId,
      ...(url ? { url } : { gutenbergId: Number(gutenbergId) }),
      license: input.license,
    },
  });
  if (!res.ok) return { error: res.error };

  revalidatePath(`/books/${bookId}`);
  return { ok: true };
}

/** Run the parser over pending texts — turns an upload into searchable chunks. */
export async function parsePendingTexts(bookId: string) {
  await requireAdmin();
  const res = await callAdminApi<{ report: { ready: number; failed: number; blocks: number } }>(
    '/admin/jobs/text-parse',
    { method: 'POST', body: { limit: 3 } },
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/books/${bookId}`);
  return { ok: true, report: res.data.report };
}

/** Remove a text, its blocks, its chunks and the stored file. */
export async function deleteBookText(bookId: string, textId: string) {
  await requireAdmin();
  const res = await callAdminApi(`/admin/texts/${textId}`, { method: 'DELETE' });
  if (!res.ok) return { error: res.error };
  revalidatePath(`/books/${bookId}`);
  return { ok: true };
}

// ── Bulk Gutenberg import (DISCOVERY.md §7.3) ───────────────────────────────

/** Mirrors GutenbergCandidate in apps/api lib/kb/gutenberg.ts. */
export type GutenbergCandidate = {
  gutenbergId: number;
  title: string;
  authors: string[];
  languages: string[];
  downloads: number;
  titleScore: number;
};

/** Free-form Gutenberg search, for rows whose proposals are wrong. */
export async function searchGutenberg(query: string) {
  await requireAdmin();
  const res = await callAdminApi<{ results: GutenbergCandidate[] }>(
    `/admin/texts/search?q=${encodeURIComponent(query)}`,
  );
  if (!res.ok) return { error: res.error as string, results: [] as GutenbergCandidate[] };
  return { results: res.data.results, error: undefined };
}

/**
 * Import confirmed book↔Gutenberg pairings. Always public domain — this path
 * only ever fetches from Gutenberg, so exposing a licence choice here would add
 * a way to get it wrong and no way to get it more right.
 */
export async function importGutenbergBatch(items: Array<{ bookId: string; gutenbergId: number }>) {
  await requireAdmin();
  if (!items.length) return { error: 'Nothing selected' };

  const res = await callAdminApi<{ imported: number; results: Array<{ bookId: string; ok: boolean; error?: string }> }>(
    '/admin/texts/import-batch',
    { method: 'POST', body: { items, license: 'public_domain' } },
  );
  if (!res.ok) return { error: res.error };

  revalidatePath('/books/texts');
  return { imported: res.data.imported, results: res.data.results };
}

/** Parse whatever is pending, across all books. */
export async function parseAllPendingTexts() {
  await requireAdmin();
  const res = await callAdminApi<{ report: { ready: number; failed: number; blocks: number } }>(
    '/admin/jobs/text-parse',
    { method: 'POST', body: { limit: 10 } },
  );
  if (!res.ok) return { error: res.error };
  revalidatePath('/books/texts');
  return { report: res.data.report };
}

/** Dismiss a book from the bulk import list — reversible, see migration 78. */
export async function skipBookText(bookId: string, reason?: string) {
  await requireAdmin();
  const res = await callAdminApi('/admin/texts/skip', {
    method: 'POST',
    body: { bookId, reason },
  });
  if (!res.ok) return { error: res.error };
  revalidatePath('/books/texts');
  return { ok: true };
}

/**
 * Add a book to the shared catalog.
 *
 * Goes through the API's admin endpoint rather than inserting here, so the book
 * arrives enriched — cover, synopsis, subjects, work key. Inserting directly
 * would create a row with a title and nothing else, which the discovery index
 * cannot do anything useful with.
 */
export async function createBook(input: {
  title: string;
  author?: string;
  isbn?: string;
  /** From a bookshop page (extractBookFromUrl); each wins over catalog enrichment. */
  publisher?: string | null;
  pageCount?: number | null;
  language?: string | null;
  synopsis?: string | null;
  coverFrontUrl?: string | null;
}) {
  await requireAdmin();
  if (!input.title.trim()) return { error: 'Title is required' };

  const res = await callAdminApi<{ book: { id: string }; existed: boolean }>('/admin/books', {
    method: 'POST',
    body: {
      title: input.title.trim(),
      author: input.author?.trim() || null,
      isbn: input.isbn?.trim() || null,
      publisher: input.publisher || null,
      pageCount: input.pageCount ?? null,
      language: input.language || null,
      synopsis: input.synopsis || null,
      coverFrontUrl: input.coverFrontUrl || null,
    },
  });
  if (!res.ok) return { error: res.error };

  revalidatePath('/books');
  return { bookId: res.data.book.id, existed: res.data.existed };
}

export interface BookDraft {
  title: string;
  author: string | null;
  isbn: string | null;
  publisher: string | null;
  pageCount: number | null;
  language: string | null;
  synopsis: string | null;
  coverUrl: string | null;
  source: 'page' | 'dr' | 'dr_match' | 'bn' | 'catalog' | 'ai' | 'partial';
  note: string | null;
  url: string;
}

const FROM_URL_ERRORS: Record<string, string> = {
  invalid_url: 'That does not look like a link.',
  blocked_host: 'That address is not allowed.',
  fetch_failed: 'The page could not be loaded.',
  blocked_by_site: 'The site refused the request and the book was not found on D&R either. Enter the ISBN instead.',
  not_html: 'That link is not a web page.',
  not_a_book: 'That page does not look like a single book.',
  ai_unavailable: 'This page has no book data, and AI reading is off (ANTHROPIC_API_KEY is not set on the API).',
  ai_failed: 'The page could not be read. Enter the details by hand.',
};

/**
 * Read a bookshop link into a draft for the New book form. Writes nothing —
 * the admin checks the fields and then adds the book with createBook.
 */
export async function extractBookFromUrl(url: string): Promise<{ draft?: BookDraft; error?: string }> {
  await requireAdmin();
  if (!url.trim()) return { error: 'Paste a link first.' };
  const res = await callAdminApi<{ draft: BookDraft }>('/admin/books/from-url', {
    method: 'POST',
    body: { url: url.trim() },
  });
  if (!res.ok) return { error: FROM_URL_ERRORS[res.error] ?? res.error };
  return { draft: res.data.draft };
}

/**
 * Have the API (re)write a book's search copy now — synopsis, meta description,
 * genres, language — and wait for it. New books get this automatically when added.
 */
export async function rewriteBookSeo(bookId: string): Promise<{ ok?: true; error?: string }> {
  await requireAdmin();
  const res = await callAdminApi(`/admin/books/${bookId}/seo`, { method: 'POST', body: {} });
  if (!res.ok) {
    return {
      error:
        res.error === 'no_copy'
          ? 'No copy came back (ANTHROPIC_API_KEY unset on the API, or the model declined).'
          : res.error,
    };
  }
  revalidatePath(`/books/${bookId}`);
  return { ok: true };
}

/** One batch of the search-copy backfill (older books). Call until `remaining` is 0. */
export async function backfillBookSeoBatch(): Promise<{
  processed?: number;
  updated?: number;
  failed?: { id: string; title: string; reason: string }[];
  remaining?: number;
  stopped?: string | null;
  error?: string;
}> {
  await requireAdmin();
  const res = await callAdminApi<{
    processed: number;
    updated: number;
    failed: { id: string; title: string; reason: string }[];
    remaining: number;
    stopped?: string | null;
  }>('/admin/jobs/backfill-book-seo', { method: 'POST', body: { limit: 10 } });
  if (!res.ok) return { error: res.error };
  return res.data;
}

export type BlurbResult = {
  id: string;
  title: string;
  status: 'written' | 'not_found' | 'rejected' | 'error';
  reason?: string;
};

/** One batch of "fill missing synopses from D&R by ISBN"; pass the last `next` back. */
export async function backfillBookBlurbsBatch(after: string | null): Promise<{
  results?: BlurbResult[];
  next?: string | null;
  stopped?: string | null;
  error?: string;
}> {
  await requireAdmin();
  const res = await callAdminApi<{ results: BlurbResult[]; next: string | null; stopped: string | null }>(
    '/admin/jobs/backfill-book-blurbs',
    { method: 'POST', body: { after, limit: 5 } },
  );
  if (!res.ok) return { error: res.error };
  return res.data;
}
