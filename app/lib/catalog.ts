import 'server-only';
import { supabaseAdmin } from './supabase/admin';

// Author/publisher identity lives in the database (app repo, migration 098):
// resolve_* matches a name on its folded key ("Yapi Kredi" = "Yapı Kredi
// Yayınları") and on the aliases merges leave behind ("YKY"), and only creates
// when nothing matches. Never compute keys here.

export type CatalogKind = 'author' | 'publisher';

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
