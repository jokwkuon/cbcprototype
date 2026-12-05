import { documentUploadsEnabled } from '../../../lib/deployment';
import { createClient } from '@supabase/supabase-js';
import { crmContext } from '../../../lib/crm-context';
import { canUploadWorkspaceFile, workspaceFileBucket, workspaceFileLimit, workspaceFileName, workspaceFileType } from '../../../lib/workspace-file';

function storage() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function result(status: string) {
  return new Response(null, { status: 303, headers: { Location: `/files?result=${status}` } });
}

async function boundedForm(request: Request) {
  const limit = workspaceFileLimit + 8192;
  const type = request.headers.get('content-type');
  if (!request.body || !type?.startsWith('multipart/form-data;') ||
      Number(request.headers.get('content-length')) > limit) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    return await new Response(Buffer.concat(chunks, total), { headers: { 'Content-Type': type } }).formData();
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  if (!documentUploadsEnabled()) return Response.json({ error: 'Document uploads are unavailable.' }, { status: 403 });
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  const originUrl = URL.parse(origin ?? '');
  if (request.headers.get('sec-fetch-site') === 'cross-site' || !originUrl ||
      (originUrl.origin !== new URL(request.url).origin && originUrl.host !== host)) {
    return new Response(null, { status: 403 });
  }
  const context = await crmContext().catch(() => null);
  if (!context || !canUploadWorkspaceFile(context.profile.role)) return new Response(null, { status: 403 });
  const service = storage();
  if (!service) return result('unavailable');
  const form = await boundedForm(request);
  const file = form?.get('file');
  if (!(file instanceof File) || file.size === 0 || file.size > workspaceFileLimit) return result('invalid');
  const name = workspaceFileName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = workspaceFileType(name, bytes);
  if (!mime) return result('invalid');
  const id = crypto.randomUUID();
  const owner = context.user.id;
  const bucket = service.storage.from(workspaceFileBucket);
  const path = `${owner}/${id}`;
  const { error: uploadError } = await bucket.upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) return result('unavailable');
  const { error: metadataError } = await service.from('workspace_files').insert({
    id, owner_id: owner, name, content_type: mime, file_size: file.size,
  });
  if (metadataError) {
    // The remote request can fail after committing. Keep the object if the
    // metadata state cannot be confirmed, to avoid a broken record.
    const existing = await service.from('workspace_files').select('id').eq('id', id).maybeSingle();
    if (!existing.error && !existing.data) {
      const removed = await bucket.remove([path]);
      if (removed.error) console.error('workspace_file_orphan_cleanup_failed');
    }
    return result('unavailable');
  }
  return result('uploaded');
}

export async function GET(request: Request) {
  const context = await crmContext().catch(() => null);
  const id = new URL(request.url).searchParams.get('id');
  if (!context || !id || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return new Response(null, { status: 404 });
  const { data, error } = await context.client.from('workspace_files').select('owner_id,name,content_type')
    .eq('id', id).eq('trashed', false).maybeSingle();
  if (error) return new Response(null, { status: 503 });
  if (!data) return new Response(null, { status: 404 });
  const service = storage();
  if (!service) return new Response(null, { status: 503 });
  const { data: file, error: readError } = await service.storage.from(workspaceFileBucket).download(`${data.owner_id}/${id}`);
  if (readError || !file) return new Response(null, { status: 503 });
  const encoded = encodeURIComponent(data.name).replaceAll(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(file.stream(), { headers: {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
