'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callAdminApi } from '@/lib/adminApi';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function updateAuthor(id: string, patch: { name: string; bio: string | null; photo_url: string | null }) {
  await requireAdmin();
  if (!patch.name.trim()) return { error: 'Name is required.' };
  const { error } = await supabaseAdmin
    .from('authors')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error?.code === '23505') {
    return { error: `Another person already has this name (or a spelling of it). Use “Merge into…” instead.` };
  }
  if (error) return { error: error.message };
  revalidatePath(`/authors/${id}`);
  revalidatePath('/authors');
  return { ok: true };
}

/** Toggle the verified badge (PRD: authors are claimable/verifiable entities). */
export async function setAuthorVerified(id: string, verified: boolean) {
  await requireAdmin();
  const { error } = await supabaseAdmin.from('authors').update({ verified }).eq('id', id);
  if (error) return { error: error.message };
  revalidatePath(`/authors/${id}`);
  revalidatePath('/authors');
  return { ok: true };
}

/** Delete an author entity. book_authors links cascade; books keep their text author. */
export async function deleteAuthor(id: string) {
  await requireAdmin();
  const { error } = await supabaseAdmin.from('authors').delete().eq('id', id);
  if (error) return { error: error.message };
  revalidatePath('/authors');
  redirect('/authors');
}

export type PersonBioTotals = { total: number; written: number; no_source: number; declined: number; other_person: number };

/** One batch of the Turkish person-bio backfill (api lib/person-bio.ts). */
export async function backfillPersonBiosBatch(): Promise<{
  processed?: number;
  updated?: number;
  failed?: { id: string; name: string; reason: string }[];
  remaining?: number;
  totals?: PersonBioTotals;
  stopped?: string | null;
  error?: string;
}> {
  await requireAdmin();
  const res = await callAdminApi<{
    processed: number;
    updated: number;
    failed: { id: string; name: string; reason: string }[];
    remaining: number;
    totals: PersonBioTotals;
    stopped?: string | null;
  }>('/admin/jobs/backfill-person-bios', { method: 'POST', body: { limit: 9 } });
  if (!res.ok) return { error: res.error };
  return res.data;
}

/** (Re)write one person's Turkish bio now. */
export async function rewritePersonBio(id: string): Promise<{ ok?: true; reason?: string | null; error?: string }> {
  await requireAdmin();
  const res = await callAdminApi<{ updated: boolean; reason: string | null }>(`/admin/authors/${id}/bio`, { method: 'POST', body: {} });
  if (!res.ok) return { error: res.error };
  revalidatePath(`/authors/${id}`);
  return res.data.updated ? { ok: true } : { ok: true, reason: res.data.reason };
}

/** One batch of one language's person pages (api lib/person-translate.ts). */
export async function backfillPersonTranslationsBatch(locale: string): Promise<{
  processed?: number;
  updated?: number;
  failed?: { id: string; name: string; reason: string }[];
  remaining?: number;
  stopped?: string | null;
  error?: string;
}> {
  await requireAdmin();
  const res = await callAdminApi<{
    processed: number;
    updated: number;
    failed: { id: string; name: string; reason: string }[];
    remaining: number;
    stopped?: string | null;
  }>('/admin/jobs/backfill-person-translations', { method: 'POST', body: { locale, limit: 10 } });
  if (!res.ok) return { error: res.error };
  return res.data;
}
