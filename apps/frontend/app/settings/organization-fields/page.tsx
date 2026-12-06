import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '../../../components/shell';
import { PageHeader } from '../../../components/ui';
import { crmContext } from '../../../lib/crm-context';
import { fieldKinds, type OrganizationField } from '../../../lib/organization-fields';
import { manageOrganizationField } from './actions';

export default async function OrganizationFieldSettings({ searchParams }: {searchParams: Promise<{result?:string}>}) {
  const { client } = await crmContext();
  if ((await client.rpc('is_workspace_admin')).data !== true) notFound();
  const {result} = await searchParams;
  const fields = await client.from('organization_fields').select('id,label,kind,position,archived')
    .order('archived').order('position').order('label').limit(100).overrideTypes<OrganizationField[], {merge:false}>();
  return <Shell>
    <PageHeader title="Organization fields" subtitle="Add fields for routine General Operations information." action={<Link href="/settings">Back to settings</Link>}/>
    {result === 'saved' && <p role="status">Organization field saved.</p>}
    {result === 'failed' && <p role="alert">The field could not be saved. Choose a unique label and check the form.</p>}
    {fields.error ? <p role="alert">Organization fields could not be loaded.</p> : <>
      <section className="card home-panel mb-4">
        <h2>Add a field</h2>
        <form action={manageOrganizationField} className="flex flex-wrap items-end gap-3 mt-3">
          <label>Field label<input required name="label" maxLength={80}/></label>
          <label>Field type<select aria-label="Field type" name="kind">{Object.entries(fieldKinds).map(([kind,name])=><option key={kind} value={kind}>{name}</option>)}</select></label>
          <label>Display order<input name="position" type="number" defaultValue={0} min={0} max={999} required/></label>
          <button type="submit">Add field</button>
        </form>
      </section>
      <section className="card home-panel">
        <h2>Existing fields</h2>
        <p>Archived fields are hidden on organization records. Restoring a field also restores access to its saved values.</p>
        {fields.data.length ? fields.data.map(field=><details key={field.id} className="account-entry">
          <summary>{field.label} · {fieldKinds[field.kind]}{field.archived ? ' · Archived' : ''}</summary>
          <form action={manageOrganizationField} className="flex flex-wrap items-end gap-3 my-3">
            <input name="id" type="hidden" value={field.id}/>
            <label>Field label<input name="label" defaultValue={field.label} maxLength={80} required/></label>
            <label>Display order<input name="position" type="number" defaultValue={field.position} min={0} max={999} required/></label>
            <label>Availability<select name="archived" defaultValue={String(field.archived)}><option value="false">Active</option><option value="true">Archived</option></select></label>
            <button type="submit">Save field</button>
          </form>
        </details>) : <p>No custom fields have been defined.</p>}
      </section>
    </>}
  </Shell>;
}
