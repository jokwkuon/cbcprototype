import { documentUploadsEnabled } from '../../../lib/deployment';
import { createHash, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { parseCrmForm, validId, ValidationError } from '../../../lib/crm-validation';
import { parseGiving } from '../../../lib/giving-validation';
import { readPdfText, suggestPdfFields } from '../../../lib/pdf-extraction';
import { importFields, isImportTarget, pdfLimit } from '../../../lib/pdf-import';
import { draftFields, importBucket, importContext, ImportError, importStorageClient } from '../../../lib/pdf-import-server';

export const runtime = 'nodejs';
export const maxDuration = 45;

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: privateHeaders });

function failure(error: unknown) {
  if (error instanceof ValidationError) return json({ error: error.message, fields: error.errors }, 422);
  if (error instanceof ImportError) return json({ error: error.message }, error.status);
  return json({ error: 'The import could not be completed. Reopen it and try again.' }, 500);
}

async function boundedBody(request: Request, limit: number) {
  if (!request.body || Number(request.headers.get('content-length')) > limit) {
    throw new ImportError(limit === pdfLimit ? 'Select a PDF of up to 4 MB.' : 'The review is too large.', 413);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        throw new ImportError(limit === pdfLimit ? 'Select a PDF of up to 4 MB.' : 'The review is too large.', 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function checkOrigin(request: Request) {
  const origin = request.headers.get('origin');
  // Next deployments may use an internal URL behind the public host.
  if (request.headers.get('sec-fetch-site') === 'cross-site'
    || (origin && origin !== new URL(request.url).origin
      && new URL(origin).host !== request.headers.get('host'))) {
    throw new ImportError('Open the import from this workspace.', 403);
  }
}

export async function GET(request: Request) {
  try {
    const { client } = await importContext();
    const url = new URL(request.url);
    const id = url.searchParams.get('id') ?? '';
    if (!validId(id)) throw new ImportError('Import not found.', 404);
    const { data: draft, error } = await client.from('document_imports').select(draftFields).eq('id', id).maybeSingle();
    if (error) throw new ImportError('Import history is unavailable.', 503);
    if (!draft) throw new ImportError('Import not found.', 404);
    if (!url.searchParams.has('preview')) return json(draft);
    if (draft.status !== 'review' && draft.status !== 'approved') throw new ImportError('Finish extraction before opening the PDF.', 409);
    if (draft.document_id) {
      const { data: document } = await client.from('documents').select('id').eq('id', draft.document_id).maybeSingle();
      if (!document) throw new ImportError('This document is unavailable.', 404);
    }
    const { data, error: downloadError } = await importStorageClient().storage.from(importBucket).download(`${id}.pdf`);
    if (downloadError || !data) throw new ImportError('The original PDF is unavailable. Try again.', 503);
    return new Response(data, { headers: {
      ...privateHeaders,
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'",
    } });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!documentUploadsEnabled()) return Response.json({ error: 'Document uploads are unavailable.' }, { status: 403 });
  try {
    checkOrigin(request);
    const { user } = await importContext();
    const service = importStorageClient();
    if (request.headers.get('content-type') !== 'application/pdf') throw new ImportError('Select a PDF file.', 415);
    let filename: string;
    try {
      filename = decodeURIComponent(request.headers.get('x-pdf-filename') ?? '').split(/[\\/]/).at(-1)!
        .replace(/[\u0000-\u001f\u007f]/g, '').trim();
    } catch { throw new ImportError('The file name is invalid.', 400); }
    if (!filename || filename.length > 255) throw new ImportError('Use a filename of up to 255 characters.', 400);
    const bytes = await boundedBody(request, pdfLimit);
    if (!/^%PDF-[12]\.\d/.test(bytes.toString('ascii', 0, 8))) throw new ImportError('This file is not a PDF.', 415);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const { error: stageError } = await service.from('document_imports').upsert({
      uploaded_by: user.id, original_filename: filename, sha256, file_size: bytes.byteLength,
    }, { onConflict: 'uploaded_by,sha256', ignoreDuplicates: true });
    if (stageError) throw new ImportError('Could not start the import. Try again.', 503);
    const lookup = service.from('document_imports').select(draftFields).eq('uploaded_by', user.id).eq('sha256', sha256);
    const { data: draft, error } = await lookup.single();
    if (error || !draft) throw new ImportError('Could not reopen the import. Try again.', 503);
    if (draft.status !== 'upload_pending') return json(draft);

    // Every writer for this path supplies the same checksum and size.
    const { error: uploadError } = await service.storage.from(importBucket).upload(`${draft.id}.pdf`, bytes, {
      contentType: 'application/pdf', upsert: true, cacheControl: '0',
    });
    if (uploadError) throw new ImportError('Could not save the PDF. Select the same file to retry.', 503);
    const { error: updateError } = await service.from('document_imports').update({ status: 'uploaded' })
      .eq('id', draft.id).eq('status', 'upload_pending');
    if (updateError) throw new ImportError('Could not confirm the upload. Select the same file to retry.', 503);
    const { data: saved } = await service.from('document_imports').select(draftFields).eq('id', draft.id).single();
    if (!saved) throw new ImportError('Reopen the import from your history.', 503);
    return json(saved, 201);
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    const { client, user, targets } = await importContext();
    let body;
    try { body = JSON.parse((await boundedBody(request, 16_384)).toString()); }
    catch (error) {
      if (error instanceof ImportError) throw error;
      throw new ImportError('Invalid review request.', 400);
    }
    if (!body || typeof body.id !== 'string' || !validId(body.id) || !Number.isSafeInteger(body.revision)) {
      throw new ImportError('Invalid import reference.', 400);
    }
    const { data: draft, error } = await client.from('document_imports').select(draftFields)
      .eq('id', body.id).maybeSingle();
    if (error) throw new ImportError('Import history is unavailable.', 503);
    if (!draft) throw new ImportError('Import not found.', 404);
    if (body.action === 'approve' && draft.status === 'approved') return json(draft);
    if (draft.revision !== body.revision) throw new ImportError('This import changed. Reopen it to continue.', 409);

    const service = importStorageClient();
    const current = { id: draft.id, uploaded_by: user.id, revision: draft.revision };
    if (body.action === 'pause') {
      const { data, error } = await service.from('document_imports').update({
        status: 'paused', attempt: null, revision: draft.revision + 1,
      }).match(current).in('status', ['uploaded', 'extracting', 'failed']).select(draftFields).maybeSingle();
      if (error || !data) throw new ImportError('This import changed. Reopen it to continue.', 409);
      return json(data);
    }
    if (body.action === 'extract') {
      const preferred = targets.find(target => target === body.target);
      const attempt = randomUUID();
      const { data: claim, error: claimError } = await service.from('document_imports').update({
        status: 'extracting', started_at: new Date().toISOString(), attempt, target: preferred ?? draft.target, issue: null, revision: draft.revision + 1,
      }).match(current).or(`status.in.(uploaded,paused,failed),and(status.eq.extracting,started_at.lt.${new Date(Date.now() - 60_000).toISOString()})`)
        .select('id,storage_path,sha256').maybeSingle();
      if (claimError || !claim) throw new ImportError('Extraction is already running or the import has changed.', 409);
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
      let result;
      try {
        const { data, error: downloadError } = await service.storage.from(importBucket).download(claim.storage_path);
        if (downloadError || !data) throw new Error('download');
        const bytes = new Uint8Array(await data.arrayBuffer());
        if (createHash('sha256').update(bytes).digest('hex') !== claim.sha256) throw new Error('checksum');
        const parsed = suggestPdfFields(await readPdfText(bytes, signal));
        const target = preferred ?? (targets.includes(parsed.classification) ? parsed.classification : targets[0]);
        result = { ...parsed, status: 'review', target, review_values: null };
      } catch (cause) {
        const issue = signal.aborted ? 'Extraction was interrupted. Try again.'
          : cause instanceof Error && ['page_limit','text_limit'].includes(cause.message) ? 'The PDF exceeds the extraction limit of 30 pages or 160,000 characters.'
          : 'Unable to read this PDF. Check that it opens and is not password-protected, then retry.';
        result = { status: 'failed', issue };
      }
      const { data, error } = await service.from('document_imports').update({
        ...result, revision: draft.revision + 2, attempt: null,
      }).eq('id', draft.id).eq('attempt', attempt).select(draftFields).maybeSingle();
      if (error || !data) throw new ImportError('Extraction ended. Reopen the import for its current status.', 409);
      return json(data);
    }
    const destination: unknown = body.target;
    if (!['save', 'approve'].includes(body.action) || draft.status !== 'review'
      || !isImportTarget(destination) || !targets.includes(destination)) {
      throw new ImportError('Choose an available review destination.', 400);
    }
    const values = new FormData();
    for (const name of ['document_name', ...importFields[destination].map(field => field.name)]) {
      const value: unknown = body.values?.[name];
      if (typeof value === 'string' && value.length <= 255 && !value.includes('\u0000')) values.set(name, value.trim());
      else if (value !== undefined) throw new ValidationError({ [name]: 'Enter up to 255 characters.' });
    }
    if (body.action === 'save') {
      const { data, error } = await service.from('document_imports').update({
        target: destination, review_values: Object.fromEntries(values), revision: draft.revision + 1,
      }).match(current).eq('status', 'review').select(draftFields).maybeSingle();
      if (error || !data) throw new ImportError('This import changed. Reopen it to continue.', 409);
      return json(data);
    }
    if (destination !== draft.target) throw new ImportError('Save the new destination before approving.', 409);
    const fields = destination === 'contribution' ? parseGiving(values, 'contribution')
      : destination === 'document' ? {} : parseCrmForm(destination, values);
    if (fields.organization_id) {
      const { data } = await client.from('organizations').select('id').eq('id', fields.organization_id).maybeSingle();
      if (!data) throw new ValidationError({ organization_id: 'Choose an existing organization.' });
    }
    const { error: approveError } = await client.rpc('approve_pdf_import', {
      import_id: draft.id, expected_revision: draft.revision,
      fields: { ...fields, document_name: values.get('document_name') },
    });
    if (approveError) throw new ImportError('Approval did not complete. Check the fields or reopen the import before retrying.', 409);
    for (const path of ['/documents', '/organizations', '/contacts', '/giving']) revalidatePath(path);
    const { data } = await client.from('document_imports').select(draftFields).eq('id', draft.id).single();
    if (!data) throw new ImportError('Reopen the import to see the approval result.', 503);
    return json(data);
  } catch (error) { return failure(error); }
}
