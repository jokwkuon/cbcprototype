'use server';

import { redirect } from 'next/navigation';
import { crmContext } from '../../lib/crm-context';

export async function saveCashReport(form: FormData) {
  const { client } = await crmContext();
  const { data, error } = await client.rpc('save_cash_received_snapshot', {
    period_start: form.get('start'), period_end: form.get('end'),
  });
  if (error || !data) redirect('/analytics?error=save');
  redirect(`/analytics?snapshot=${data}`);
}
