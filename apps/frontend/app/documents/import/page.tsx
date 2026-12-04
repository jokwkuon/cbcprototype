import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '../../../components/shell';
import { PageHeader } from '../../../components/ui';
import { crmContext } from '../../../lib/crm-context';
import { isImportTarget, targetsFor, type ImportDraft } from '../../../lib/pdf-import';
import { draftFields } from '../../../lib/pdf-import-server';
import { validId } from '../../../lib/crm-validation';
import { readAll } from '../../../lib/read-all';
import { PdfImport } from './pdf-import-workspace';

export default async function ImportPage({ searchParams }: {
  searchParams: Promise<{ id?: string; target?: string }>;
}) {
  const { client, profile } = await crmContext();
  const targets = targetsFor(profile.role);
  if (!targets.length) notFound();
  const { id, target } = await searchParams;
  const preferred = isImportTarget(target) && targets.includes(target) ? target : undefined;
  if (id && (typeof id !== 'string' || !validId(id))) notFound();
  const [history, selected, orgs] = await Promise.all([
    client.from('document_imports').select(draftFields).order('created_at', { ascending: false }).limit(15),
    id ? client.from('document_imports').select(draftFields).eq('id', id).maybeSingle() : null,
    readAll<{ id: string; name: string }>((from, to) => client.from('organizations')
      .select('id,name', { count: 'exact' }).order('name').order('id').range(from, to)).catch(() => null),
  ]);
  if (id && !selected?.error && !selected?.data) notFound();
  return <Shell>
    <PageHeader title="Import from PDF" subtitle="Upload a document, verify the suggested fields and approve the record when it’s ready."
      action={<Link className="button button-secondary" href="/documents">Back to Documents</Link>}/>
    {history.error || selected?.error
      ? <p role="alert" className="card p-5">PDF imports are unavailable. <Link href="/documents/import">Reload import history</Link></p>
      : <PdfImport key={id ?? preferred ?? 'new'} recent={history.data as ImportDraft[]}
          initial={selected?.data as ImportDraft | null ?? null} preferred={preferred} targets={targets} orgs={orgs}/>}
  </Shell>;
}
