import Link from 'next/link';
import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { crmContext } from '../../lib/crm-context';
import { addDirectoryRelationship } from './actions';

const classifications = [
  'Sponsor', 'Scholarship recipient', 'Alumni', 'Mentor', 'Mentee', 'Member',
  'Team member', 'Board member', 'Volunteer', 'Partner organization',
];

export async function DirectoryRelationships({ classification, query, result }: {
  classification?: string; query?: string; result?: string;
}) {
  const { client, canWrite } = await crmContext();
  const operations = (await assignedWorkspaces()).find(scope => scope.slug === 'operations');
  if (!operations) return null;
  const filter = classifications.includes(classification ?? '') ? classification : undefined;
  const term = typeof query === 'string' ? query.trim().slice(0, 100).replaceAll(/[%_\\*]/g, '') : '';
  const canAdd = canWrite && operations.capabilities.includes('create');
  const peopleQuery = client.from('contacts').select('id,first_name,last_name').order('last_name').order('id').limit(250);
  const orgQuery = client.from('organizations').select('id,name').order('name').order('id').limit(250);
  let classesQuery = client.from('directory_classification_details')
    .select('id,contact_id,organization_id,classification,display_name')
    .order('classification').order('id').limit(250);
  if (term) classesQuery = classesQuery.ilike('display_name', `%${term}%`);
  if (filter) classesQuery = classesQuery.eq('classification', filter);
  const [classes, affiliations, people, organizations] = await Promise.all([
    classesQuery,
    client.from('contact_affiliations').select('id,contact_id,organization_id,relationship,started_on,ended_on,contacts(first_name,last_name),organizations(name)')
      .order('created_at', { ascending: false }).limit(20)
      .overrideTypes<{ id: string; contact_id: string; organization_id: string; relationship: string; started_on: string | null; ended_on: string | null;
        contacts: { first_name: string; last_name: string } | null; organizations: { name: string } | null }[], { merge: false }>(),
    canAdd ? peopleQuery : null, canAdd ? orgQuery : null,
  ]);
  const personName = (person: { first_name: string; last_name: string } | null) =>
    person ? `${person.first_name} ${person.last_name}` : 'Contact unavailable';
  const rows = classes.data ?? [];
  const choices = (name: 'contact' | 'organization', required = false) => <label>{name === 'contact' ? 'Person' : 'Organization'}
    <select name={name} required={required}>
      <option value="">Choose {name === 'contact' ? 'a person' : 'an organization'}</option>
      {name === 'contact' ? people?.data?.map(person => <option key={person.id} value={person.id}>{personName(person)}</option>)
        : organizations?.data?.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
    </select>
  </label>;
  return <section className="grid gap-4 mt-6">
    <section className="card p-5">
      <h2>Classifications</h2>
      {result === 'saved' && <p role="status">Directory updated.</p>}
      {result === 'failed' && <p role="alert">The change could not be saved. Check the selected record and try again.</p>}
      <form className="flex flex-wrap items-end gap-3 my-3">
        <label>Name<input name="q" defaultValue={query} maxLength={100}/></label>
        <label>Classification<select name="classification" defaultValue={filter ?? ''}>
          <option value="">All classifications</option>
          {classifications.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <button className="button">Search directory</button>
      </form>
      {classes.error ? <p role="alert">Classifications could not be loaded.</p> : rows.length ? <ul>
        {rows.map(row => <li className="follow-up-row" key={row.id}>
          <Link href={row.contact_id ? `/contacts/${row.contact_id}` : `/organizations/${row.organization_id}`}>{row.display_name}</Link>
          <p>{row.classification}</p>
        </li>)}
      </ul> : <p>{term || filter ? 'No classifications match your search.' : 'No classifications have been added.'}</p>}
      {canAdd && !people?.error && !organizations?.error && <details className="mt-4">
        <summary>Add classification</summary>
        <form action={addDirectoryRelationship} className="grid gap-3 mt-3">
          <input type="hidden" name="kind" value="classification"/>
          <p>Choose one person or organization.</p>
          {choices('contact')}{choices('organization')}
          <label>Classification<select name="classification" required defaultValue=""><option value="" disabled>Choose a classification</option>
            {classifications.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <button className="button button-primary">Save classification</button>
        </form>
      </details>}
    </section>
    <section className="card p-5">
      <h2>Additional affiliations</h2>
      {affiliations.error ? <p role="alert">Affiliations could not be loaded.</p> : affiliations.data.length ? <ul>
        {affiliations.data.map(item => <li className="follow-up-row" key={item.id}>
          <Link href={`/contacts/${item.contact_id}`}>{personName(item.contacts)}</Link>
          {' · '}<Link href={`/organizations/${item.organization_id}`}>{item.organizations?.name}</Link>
          <p>{item.relationship}{item.started_on && ` · From ${item.started_on}`}{item.ended_on && ` · Ended ${item.ended_on}`}</p>
        </li>)}
      </ul> : <p>No additional affiliations have been recorded.</p>}
      {canAdd && !people?.error && !organizations?.error && <details className="mt-4"><summary>Link another organization</summary>
        <form action={addDirectoryRelationship} className="grid gap-3 mt-3">
          <input type="hidden" name="kind" value="affiliation"/>
          {choices('contact', true)}{choices('organization', true)}
          <label>Relationship<input name="relationship" required maxLength={120}/></label>
          <label>Start date<input name="startedOn" type="date"/></label>
          <label>End date<input name="endedOn" type="date"/></label>
          <button className="button button-primary">Save affiliation</button>
        </form>
      </details>}
    </section>
  </section>;
}
