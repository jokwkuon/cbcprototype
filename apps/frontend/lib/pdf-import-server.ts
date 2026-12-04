import { createClient } from '@supabase/supabase-js';
import { crmContext } from './crm-context';
import { targetsFor } from './pdf-import';

export const importBucket = 'cbc-import-pdfs';
export const draftFields = 'id,original_filename,file_size,created_at,status,classification,target,extraction,review_values,issue,revision,document_id,record_id';

export class ImportError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function importContext() {
  const context = await crmContext().catch(() => null);
  const targets = targetsFor(context?.profile.role ?? '');
  if (!context || !targets.length) throw new ImportError('Your account cannot import PDFs.', 403);
  return { ...context, targets };
}

export function importStorageClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new ImportError('PDF storage is unavailable. Contact your workspace administrator.', 503);
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
