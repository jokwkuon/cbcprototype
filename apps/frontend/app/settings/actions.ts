'use server';

import { syntheticAuthOperator } from '../../lib/synthetic-auth-admin';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { crmContext } from '../../lib/crm-context';

export async function manageAccess(form: FormData) {
  const { client } = await crmContext();
  const fields = (key: string) => String(form.get(key) ?? '');
  const operation = fields('operation');
  const subject = fields('subject');
  const scope = fields('scope');
  const record = fields('record');
  const enabled = fields('intent') !== 'revoke' && fields('status') !== 'inactive';
  const { error } = operation === 'finance_classification'
    ? await client.rpc('approve_finance_classification', { record_id: record || null })
    : await client.rpc('manage_workspace_access', {
    operation, subject: subject || null, scope: scope || null, record_id: record || null,
    requested_role: fields('role') || null, enabled,
    permissions: operation === 'assignment' ? ['view', ...form.getAll('capability')] : null,
    workspace_name: fields('workspaceName') || null, classification: fields('classification') || null,
  });
  revalidatePath('/settings');
  redirect(error ? '/settings?access=failed#administration' : '/settings?access=saved#administration');
}

export async function createSyntheticInvitation(form: FormData) {
  const { client } = await crmContext();
  const { data, error } = await client.rpc('is_workspace_admin');
  const operator = data === true && !error ? syntheticAuthOperator() : null;
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const fullName = String(form.get('fullName') ?? '').trim();
  // The built-in runner uses the synthetic loopback stacks. No transport is invoked.
  if (!operator
    || !/^[a-z0-9][a-z0-9._-]{0,63}@example\.test$/.test(email)
    || !fullName || fullName.length > 100) redirect('/settings?access=failed#administration');
  const invitation = await operator.auth.admin.generateLink({ type: 'invite', email, options: {
    data: { full_name: fullName, cbc_synthetic_demo: true },
  } });
  // GenerateLink stores the pending invitation in local Auth. Never serialize its token or callback.
  if (invitation.error || !invitation.data.user) redirect('/settings?access=failed#administration');
  revalidatePath('/settings');
  redirect('/settings?access=invited#administration');
}
