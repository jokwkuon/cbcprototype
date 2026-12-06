'use server';

import { hostedAuthOperator, syntheticAuthOperator } from '../../lib/synthetic-auth-admin';
import { accountEmailOrigin } from '../../lib/deployment';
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
  const expiry = fields('recipientExpiry');
  if (operation === 'recipient_grant' && enabled && expiry &&
      (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(expiry) || !Number.isFinite(Date.parse(expiry + 'Z')))) {
    redirect('/settings?access=failed#administration');
  }
  const { error } = operation === 'finance_classification'
    ? await client.rpc('approve_finance_classification', { record_id: record || null })
    : operation === 'delegated_assignment'
    ? await client.rpc('manage_local_workspace_member', { scope, subject: subject || null, enabled })
    : operation === 'recipient_grant'
    ? await client.rpc('manage_recipient_grant', { record_id: record || null, scope, subject: subject || null, enabled, expiry: enabled && expiry ? expiry + 'Z' : null })
    : operation === 'document_classification' || operation === 'document_grant'
    ? await client.rpc('manage_document_access', { operation, record_id: record || null, subject: subject || null, scope: scope || null, enabled })
    : operation === 'operational_classification'
    ? await client.rpc('classify_operational_record', { record_id: record || null, scope, kind: fields('kind') })
    : operation === 'program_classification'
    ? await client.rpc('classify_program_record', { record_id: record || null, scope, kind: fields('kind') })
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

export async function inviteAccount(form: FormData) {
  const { client } = await crmContext();
  const { data, error } = await client.rpc('is_workspace_admin');
  const operator = data === true && !error ? hostedAuthOperator() : null;
  const origin = accountEmailOrigin();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const fullName = String(form.get('fullName') ?? '').trim();
  if (!operator || !origin || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !fullName || fullName.length > 100) redirect('/settings?access=failed#administration');
  const invitation = await operator.auth.admin.inviteUserByEmail(email, {
    redirectTo: origin + '/auth/confirm', data: { full_name: fullName },
  });
  revalidatePath('/settings');
  redirect(invitation.error ? '/settings?access=failed#administration' : '/settings?access=sent#administration');
}
