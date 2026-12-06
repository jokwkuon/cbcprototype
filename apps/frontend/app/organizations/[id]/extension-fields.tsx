import { redirect } from 'next/navigation';
import { crmContext } from '../../../lib/crm-context';
import { assignedWorkspaces } from '../../../lib/assigned-workspaces';
import { validId } from '../../../lib/crm-validation';
import type { OrganizationField } from '../../../lib/organization-fields';

async function saveField(organization: string, field: string, form: FormData) {
  'use server';
  if (!validId(organization) || !validId(field)) return;
  const path = `/organizations/${organization}`;
  const [{ client, canWrite }, scopes] = await Promise.all([crmContext(), assignedWorkspaces()]);
  if (!canWrite || !scopes.some(scope => scope.slug === 'operations' && scope.capabilities.includes('edit'))) {
    redirect(`${path}?field=failed#organization-fields`);
  }
  const value = String(form.get('value') ?? '').trim();
  const result = !value
    ? await client.from('organization_field_values').delete().eq('organization_id',organization).eq('field_id',field)
    : await client.rpc('save_organization_field_value', {record_id:organization,definition_id:field,field_value:value});
  redirect(`${path}?field=${result.error ? 'failed' : 'saved'}#organization-fields`);
}

export async function ExtensionFields({organization, notice}: {organization:string; notice?:string}) {
  const ops = (await assignedWorkspaces()).find(scope=>scope.slug==='operations' && scope.capabilities.includes('view'));
  if (!ops) return null;
  const {client,canWrite} = await crmContext();
  const canEdit = canWrite && ops.capabilities.includes('edit');
  const fields = await client.from('organization_fields').select('id,label,kind,position,archived').eq('archived',false)
    .order('position').order('label').limit(100).overrideTypes<OrganizationField[],{merge:false}>();
  if (fields.error) return <p role="alert">Additional organization fields could not be loaded.</p>;
  if (!fields.data.length) return null;
  const values = await client.from('organization_field_values').select('field_id,value').eq('organization_id',organization)
    .in('field_id',fields.data.map(field=>field.id));
  if (values.error) return <p role="alert">Additional organization fields could not be loaded.</p>;
  const byField = new Map(values.data.map(row=>[row.field_id,row.value]));
  return <section className="card home-panel my-5" id="organization-fields">
    <h2>Additional organization details</h2>
    {notice==='saved' && <p role="status">Organization details updated.</p>}
    {notice==='failed' && <p role="alert">The field could not be updated. Check its value and your access.</p>}
    {canEdit ? <div className="grid gap-3 md:grid-cols-2">{fields.data.map(field=>{
      const current=String(byField.get(field.id) ?? '');
      return <form key={field.id} action={saveField.bind(null,organization,field.id)} className="flex flex-wrap items-end gap-3">
        <label>{field.label}
          {field.kind==='boolean' ? <select name="value" defaultValue={current}><option value="">Not recorded</option><option value="true">Yes</option><option value="false">No</option></select>
          : field.kind==='long_text' ? <textarea name="value" defaultValue={current} maxLength={4000}/>
          : <input name="value" type={field.kind} defaultValue={current} step={field.kind==='number' ? 'any' : undefined} maxLength={field.kind==='text' ? 240 : undefined}/>}
        </label>
        <button type="submit" aria-label={`Save ${field.label}`}>Save</button>
      </form>;
    })}</div> : <dl>{fields.data.map(field=>{
      const value = byField.get(field.id);
      return <div key={field.id} className="follow-up-row"><dt>{field.label}</dt><dd>{value===true ? 'Yes' : value===false ? 'No' : value == null ? 'Not recorded' : String(value)}</dd></div>;
    })}</dl>}
  </section>;
}
