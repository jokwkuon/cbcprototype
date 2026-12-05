import { FileSelection } from '../../components/file-selection';
import { documentUploadsEnabled } from '../../lib/deployment';
import Link from 'next/link';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { localDate } from '../../lib/presentation';
import { canUploadWorkspaceFile } from '../../lib/workspace-file';
import { changeFileTrashState } from './actions';

const messages: Record<string, string> = {
  uploaded: 'File uploaded.',
  restored: 'File restored.',
  trashed: 'File moved to Trash.',
  invalid: 'Choose a supported PDF, PNG or JPEG file up to 4 MB.',
  unavailable: 'The file operation could not be completed. Reload and try again.',
};

export default async function FilesPage({ searchParams }: { searchParams: Promise<{ q?: string; view?: string; result?: string }> }) {
  const { q = '', view, result } = await searchParams;
  const { client, profile } = await crmContext();
  const canUpload = documentUploadsEnabled() && canUploadWorkspaceFile(profile.role);
  const trashed = view === 'trash';
  const search = q.trim().slice(0, 120);
  const literal = search.replace(/[\\%_]/g, char => `\\${char}`);
  let query = client.from('workspace_files').select('id,name,content_type,file_size,created_at')
    .eq('trashed', trashed).order('created_at', { ascending: false }).order('id').limit(100);
  if (literal) query = query.ilike('name', `%${literal}%`);
  const { data, error } = await query;

  return <Shell>
    <PageHeader title={trashed ? 'File trash' : 'Files'} subtitle="Files you upload are private to your account." />
    <nav aria-label="File views" className="mb-4 flex flex-wrap gap-4">
      <Link href="/files" aria-current={!trashed ? 'page' : undefined}>My files</Link>
      <Link href="/files?view=trash" aria-current={trashed ? 'page' : undefined}>Trash</Link>
      <Link href="/documents">Linked document records</Link>
      {canUpload && <Link href="/documents/import">Review a PDF import</Link>}
    </nav>
    {result && Object.hasOwn(messages, result) && <p role={['unavailable', 'invalid'].includes(result) ? 'alert' : 'status'}>{messages[result]}</p>}
    {canUpload && !trashed && <form method="post" encType="multipart/form-data" action="/api/workspace-files" className="file-upload-form flex flex-wrap gap-3 my-4">
      <FileSelection/>
      <button type="submit">Upload</button>
    </form>}
    <form className="flex flex-wrap gap-3 my-4">
      {trashed && <input type="hidden" name="view" value="trash" />}
      <label>Search filenames<input name="q" defaultValue={search} maxLength={120} /></label>
      <button type="submit">Search</button>
    </form>
    {error ? <p role="alert">The file list is unavailable.</p> : data?.length ? <ul className="card p-5">
      {data.map(file => <li className="follow-up-row" key={file.id}>
        <strong>{file.name}</strong>
        <p>{localDate(file.created_at)} · {Math.ceil(file.file_size / 1024)} KB</p>
        <div className="flex flex-wrap items-center gap-3 mt-2">
          {!trashed && <a className="button" href={`/api/workspace-files?id=${file.id}`}>Download</a>}
          {canUpload && <form action={changeFileTrashState.bind(null, file.id, !trashed)}>
            <button type="submit">{trashed ? 'Restore' : 'Move to Trash'}</button>
          </form>}
        </div>
      </li>)}
    </ul> : <p>{search ? 'No matching files.' : trashed ? 'Trash is empty.' : 'You have no uploaded files.'}</p>}
  </Shell>;
}
