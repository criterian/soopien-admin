import 'server-only';
import { supabaseAdmin } from './supabase/admin';

// Author/publisher identity lives in the database (app repo, migration 098):
// resolve_* matches a name on its folded key ("Yapi Kredi" = "Yapı Kredi
// Yayınları") and on the aliases merges leave behind ("YKY"), and only creates
// when nothing matches. Never compute keys here.

export type CatalogKind = 'author' | 'publisher';

/** What the Duplicates page can merge: books have no aliases or find-or-create, only a merge. */
export type MergeKind = CatalogKind | 'book';
export const mergeTable = (kind: MergeKind) => (kind === 'book' ? 'books' : kindTable(kind));

export const kindTable = (kind: CatalogKind) => (kind === 'author' ? 'authors' : 'publishers');

/** Find-or-create by name. Returns the entity's id and its canonical name. */
export async function resolveEntity(kind: CatalogKind, name: string): Promise<{ id: string; name: string } | null> {
  const { data: id, error } = await supabaseAdmin.rpc(kind === 'author' ? 'resolve_author' : 'resolve_publisher', {
    p_name: name,
  });
  if (error || !id) return null;
  const { data } = await supabaseAdmin.from(kindTable(kind)).select('id, name').eq('id', id as string).maybeSingle();
  return (data as { id: string; name: string } | null) ?? null;
}

export type Alias = { alias_key: string; name: string; created_at: string };

/** Other spellings that resolve to this entity (left behind by merges). */
export async function listAliases(kind: CatalogKind, id: string): Promise<Alias[]> {
  const { data } = await supabaseAdmin
    .from(kind === 'author' ? 'author_aliases' : 'publisher_aliases')
    .select('alias_key, name, created_at')
    .eq(kind === 'author' ? 'author_id' : 'publisher_id', id)
    .order('name');
  return (data ?? []) as Alias[];
}

export type DuplicatePair = {
  a_id: string;
  a_name: string;
  a_refs: number;
  b_id: string;
  b_name: string;
  b_refs: number;
  score: number;
};

/** Near-duplicates to review: similar keys, or one name's words inside the other's. */
export async function listDuplicateCandidates(kind: CatalogKind, limit = 100): Promise<DuplicatePair[]> {
  const { data, error } = await supabaseAdmin.rpc('catalog_duplicate_candidates', { p_kind: kind, p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as DuplicatePair[]).map((p) => ({ ...p, a_refs: Number(p.a_refs), b_refs: Number(p.b_refs) }));
}

export type BookSide = {
  id: string;
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  language: string | null;
  page_count: number | null;
  cover: string | null;
  created_at: string;
  added_by: string | null;
  readers: number;
  clips: number;
  reviews: number;
};

/**
 * same: same title, author and publisher. similar: same author, close titles.
 * edition: same title, another publisher or language, so usually not a duplicate.
 */
export type BookTier = 'same' | 'similar' | 'edition';
export type BookPair = { tier: BookTier; score: number; a: BookSide; b: BookSide };

/** Likely duplicate books, up to `limit` per tier (app repo, migration 112). */
export async function listBookDuplicates(limit = 200): Promise<BookPair[]> {
  const { data, error } = await supabaseAdmin.rpc('book_duplicate_candidates', { p_limit: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as BookPair[];
}

/** ISBNs of duplicates merged into this book; scanning one still finds it. */
export async function listBookIsbns(id: string): Promise<Alias[]> {
  const { data } = await supabaseAdmin.from('book_isbns').select('isbn, created_at').eq('book_id', id).order('isbn');
  return ((data ?? []) as { isbn: string; created_at: string }[]).map((r) => ({
    alias_key: r.isbn,
    name: r.isbn,
    created_at: r.created_at,
  }));
}

/** Every book as a pickable label. Editions share a title, so publisher and ISBN tell them apart. */
export async function listBookOptions(): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from('books')
      .select('id, title, author, publisher, isbn')
      .order('title', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const b of (data ?? []) as Pick<BookSide, 'id' | 'title' | 'author' | 'publisher' | 'isbn'>[]) {
      out.push({ id: b.id, name: [b.title, b.author, b.publisher, b.isbn ?? `no ISBN, ${b.id.slice(0, 8)}`].filter(Boolean).join(' · ') });
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/**
 * Every entity's id and name, A→Z, paged past PostgREST's row cap (1000), so
 * pickers see all of them rather than the first thousand.
 */
export async function listEntityOptions(kind: CatalogKind): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from(kindTable(kind))
      .select('id, name')
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as { id: string; name: string }[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
