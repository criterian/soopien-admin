import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MergeCard } from '@/components/MergeCard';
import { listAliases, listEntityOptions } from '@/lib/catalog';
import { getAuthor } from '../data';
import { AuthorEditForm } from './AuthorEditForm';
import { PersonBioPanel } from './PersonBioPanel';

export const dynamic = 'force-dynamic';

export default async function AuthorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [res, options, aliases] = await Promise.all([
    getAuthor(id),
    listEntityOptions('author'),
    listAliases('author', id),
  ]);
  if (!res) notFound();
  const { author, books, films } = res;

  const bits = [
    books.length ? `${books.length} book${books.length === 1 ? '' : 's'}` : null,
    films.length ? `${films.length} film credit${films.length === 1 ? '' : 's'}` : null,
    author.claimed_by ? 'claimed' : null,
  ].filter(Boolean);

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link href="/authors" className="muted" style={{ fontSize: 13 }}>
          ← People
        </Link>
      </div>

      <div className="page-head">
        <div>
          <h1 style={{ fontSize: 26 }}>{author.name}</h1>
          <div className="sub">{bits.length ? bits.join(' · ') : 'No credits'}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 24, alignItems: 'start' }}>
        <AuthorEditForm author={author} />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <PersonBioPanel
            id={author.id}
            status={author.bio_status}
            seoDescription={author.seo_description}
            generatedAt={author.bio_generated_at}
            model={author.bio_model}
            wikidataId={author.wikidata_id}
            tmdbPersonId={author.tmdb_person_id}
          />
          <div className="card" style={{ padding: 18 }}>
            <h2 style={{ fontSize: 15, marginBottom: 12 }}>Books</h2>
            {books.length === 0 ? (
              <div className="muted" style={{ fontSize: 13 }}>No linked books.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {books.map((b) => (
                  <Link key={`${b.id}-${b.role}`} href={`/books/${b.id}`} style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.title}</span>
                    {b.role !== 'author' ? <span className="chip">{b.role}</span> : null}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="card" style={{ padding: 18 }}>
            <h2 style={{ fontSize: 15, marginBottom: 12 }}>Film credits</h2>
            {films.length === 0 ? (
              <div className="muted" style={{ fontSize: 13 }}>No linked films.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {films.map((fm) => (
                  <Link key={`${fm.id}-${fm.role}`} href={`/films/${fm.id}`} style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {fm.title}
                      {fm.character ? <span className="muted"> — {fm.character}</span> : null}
                    </span>
                    <span className="chip">{fm.role}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <MergeCard kind="author" id={author.id} name={author.name} options={options} aliases={aliases} />
        </div>
      </div>
    </div>
  );
}
