'use server';

import { redirect } from 'next/navigation';
import { crmContext } from '../../lib/crm-context';
import { validId } from '../../lib/crm-validation';

export async function addDirectoryRelationship(form: FormData) {
  const { client, canWrite } = await crmContext();
  const kind = form.get('kind');
  const contact = String(form.get('contact') ?? '');
  const organization = String(form.get('organization') ?? '');
  if (!canWrite || (contact && !validId(contact)) || (organization && !validId(organization))) {
    redirect('/directory?result=failed');
  }
  if (kind === 'classification' && !!contact !== !!organization) {
    const result = await client.from('directory_classifications').insert({
      contact_id: contact || null, organization_id: organization || null,
      classification: String(form.get('classification') ?? ''),
    });
    redirect(result.error ? '/directory?result=failed' : '/directory?result=saved');
  }
  if (kind === 'affiliation' && contact && organization) {
    const result = await client.from('contact_affiliations').insert({
      contact_id: contact, organization_id: organization,
      relationship: String(form.get('relationship') ?? '').trim(),
      started_on: String(form.get('startedOn') ?? '') || null,
      ended_on: String(form.get('endedOn') ?? '') || null,
    });
    redirect(result.error ? '/directory?result=failed' : '/directory?result=saved');
  }
  redirect('/directory?result=failed');
}
