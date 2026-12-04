'use server';

import { redirect } from 'next/navigation';
import { crmContext } from '../../lib/crm-context';

export async function changeFileTrashState(id: string, trashed: boolean) {
  const { client } = await crmContext();
  const { data, error } = await client.from('workspace_files').update({ trashed }).eq('id', id)
    .eq('trashed', !trashed).select('id').maybeSingle();
  if (error || !data) redirect('/files?result=unavailable');
  redirect(trashed ? '/files?result=trashed' : '/files?view=trash&result=restored');
}
