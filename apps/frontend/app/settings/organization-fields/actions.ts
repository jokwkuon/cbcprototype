'use server';

import { redirect } from 'next/navigation';
import { crmContext } from '../../../lib/crm-context';
import { validId } from '../../../lib/crm-validation';
import { fieldKinds } from '../../../lib/organization-fields';

const path = '/settings/organization-fields';

export async function manageOrganizationField(form: FormData) {
  const { client } = await crmContext();
  const id = String(form.get('id') ?? '');
  const label = String(form.get('label') ?? '').trim();
  const position = Number(form.get('position'));
  const kind = String(form.get('kind') ?? '');
  if (!label || label.length > 80 || !Number.isInteger(position) || position < 0 || position > 999) redirect(path + '?result=failed');

  if (id && !validId(id)) redirect(path + '?result=failed');
  if (!id && !Object.hasOwn(fieldKinds, kind)) redirect(path + '?result=failed');
  const response = id
    ? await client.from('organization_fields').update({label, position, archived:form.get('archived') === 'true'}).eq('id', id).select('id').maybeSingle()
    : await client.from('organization_fields').insert({label, kind, position}).select('id').maybeSingle();
  redirect(path + (response.error || !response.data ? '?result=failed' : '?result=saved'));
}
