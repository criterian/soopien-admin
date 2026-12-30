'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { mergeTable, type MergeKind } from '@/lib/catalog';
import { supabaseAdmin } from '@/lib/supabase/admin';

const KINDS: readonly MergeKind[] = ['author', 'publisher', 'book'];
const MERGE_FN: Record<MergeKind, string> = { author: 'merge_authors', publisher: 'merge_publishers', book: 'merge_books' };

/**
 * Merge `drop` into `keep` (merge_authors / merge_publishers / merge_books, one
 * transaction): everything linked moves over, empty fields are filled from the
 * duplicate, its name (a book's ISBN) stays behind as an alias, and its old URL
 * redirects.
 */
export async function mergeEntities(kind: MergeKind, keep: string, drop: string) {
  const admin = await requireAdmin();
  if (!KINDS.includes(kind)) return { error: 'Unknown kind.' };
  if (!keep || !drop || keep === drop) return { error: 'Pick two different records.' };
  const { error } = await supabaseAdmin.rpc(MERGE_FN[kind], {
    p_keep: keep,
    p_drop: drop,
    p_by: admin.id,
  });
  if (error) return { error: error.message };
  const base = `/${mergeTable(kind)}`;
  revalidatePath('/duplicates');
  revalidatePath(base);
  revalidatePath(`${base}/${keep}`);
  revalidatePath('/books');
  return { ok: true };
}

/** Remember that two records are different, so the candidate list stops offering them. */
export async function markNotDuplicates(kind: MergeKind, a: string, b: string) {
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
