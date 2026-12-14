'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { kindTable, type CatalogKind } from '@/lib/catalog';
import { supabaseAdmin } from '@/lib/supabase/admin';

const KINDS: readonly CatalogKind[] = ['author', 'publisher'];

/**
 * Merge `drop` into `keep` (merge_authors / merge_publishers, one transaction):
 * books and films move over, empty fields are filled from the duplicate, its
 * name stays behind as an alias, and its old URL redirects.
 */
export async function mergeEntities(kind: CatalogKind, keep: string, drop: string) {
  const admin = await requireAdmin();
  if (!KINDS.includes(kind)) return { error: 'Unknown kind.' };
  if (!keep || !drop || keep === drop) return { error: 'Pick two different records.' };
  const { error } = await supabaseAdmin.rpc(kind === 'author' ? 'merge_authors' : 'merge_publishers', {
    p_keep: keep,
    p_drop: drop,
    p_by: admin.id,
  });
  if (error) return { error: error.message };
  const base = `/${kindTable(kind)}`;
  revalidatePath('/duplicates');
  revalidatePath(base);
  revalidatePath(`${base}/${keep}`);
  revalidatePath('/books');
  return { ok: true };
}

/** Remember that two records are different, so the candidate list stops offering them. */
export async function markNotDuplicates(kind: CatalogKind, a: string, b: string) {
  await requireAdmin();
  if (!KINDS.includes(kind)) return { error: 'Unknown kind.' };
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const { error } = await supabaseAdmin
    .from('catalog_not_duplicates')
    .upsert({ kind, a: lo, b: hi }, { onConflict: 'kind,a,b' });
  if (error) return { error: error.message };
  revalidatePath('/duplicates');
  return { ok: true };
}
