import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '../../../components/shell';
import { PageHeader } from '../../../components/ui';
import { crmContext } from '../../../lib/crm-context';
import { localDate } from '../../../lib/presentation';
import { assignedWorkspaces } from '../../../lib/assigned-workspaces';
import { changeRegistration, updateEvent } from '../actions';

type Registration = {
  contact_id: string;
  cancelled_at: string | null;
  checked_in_at: string | null;
  contacts: { first_name: string; last_name: string } | null;
};

const messages: Record<string, string> = {
  saved: 'Registration updated.',
  'event-saved': 'Event updated.',
  'event-save-failed': 'The changes could not be saved. Check the event details and your access.',
  'already-registered': 'This person already has a registration.',
  'save-failed': 'The registration could not be updated. Check its current status and try again.',
};

export default async function EventPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; result?: string }>;
}) {
  const { id } = await params;
  const { q = '', result } = await searchParams;
  const { client, canWrite } = await crmContext();
  const { data: event, error } = await client.from('event_instances').select('id,name,starts_at,venue,capacity,workspace_slug,funding_reference_id')
    .eq('id', id).maybeSingle();
  if (error) throw new Error('Unable to load this event.');
  if (!event) notFound();
  const capabilities = (await assignedWorkspaces()).find(scope => scope.slug === event.workspace_slug)?.capabilities ?? [];
  const edit = canWrite && capabilities.includes('edit');
  const register = canWrite && capabilities.includes('create');
  const search = q.trim().slice(0, 80).replaceAll(/[%_\\]/g, '');
  const [registrations, contacts] = canWrite ? await Promise.all([
    client.from('event_registrations').select('contact_id,cancelled_at,checked_in_at,contacts(first_name,last_name)')
      .eq('event_id', id).order('registered_at').order('contact_id').limit(100).overrideTypes<Registration[], { merge: false }>(),
    register && search ? client.from('contacts').select('id,first_name,last_name')
      .ilike('last_name', `%${search}%`).order('last_name').order('id').limit(20) : null,
  ]) : [null, null];

  const reference = event.funding_reference_id;
  const { data: fundingRefs } = edit
    ? await client.from('funding_initiatives').select('id,name').eq('kind','Event').order('name').limit(200)
    : { data: null };
  const [documents, funding] = reference ? await Promise.all([
    client.from('documents').select('id,name').eq('initiative_id', reference).order('name').limit(20),
    client.from('contribution_details').select('id,organization_name,contact_name').eq('event_id', reference).limit(20),
  ]) : [null, null];
  const action = changeRegistration.bind(null, id);
  return <Shell>
    <PageHeader title={event.name} action={<Link className="button button-secondary" href="/events">All events</Link>} />
    <p><time dateTime={event.starts_at}>{localDate(event.starts_at, true)} Calgary time</time>{event.venue && ` · ${event.venue}`}
      {event.capacity !== null && ` · Capacity ${event.capacity}`}</p>
    {result && Object.hasOwn(messages, result) && <p role={['saved','event-saved'].includes(result) ? 'status' : 'alert'}>{messages[result]}</p>}
    {edit && <details className="card p-5 my-5">
      <summary>Edit event</summary>
      <form action={updateEvent.bind(null, id)} className="grid gap-3 mt-4">
        <label>Event name<input name="name" defaultValue={event.name} required maxLength={160}/></label>
        <label>Start time (UTC)<input type="datetime-local" name="startsAt" defaultValue={new Date(event.starts_at).toISOString().slice(0,16)} required/></label>
        <label>Venue<input name="venue" defaultValue={event.venue ?? ''} maxLength={240}/></label>
        <label>Capacity<input name="capacity" type="number" min={0} max={999999999} defaultValue={event.capacity ?? ''}/></label>
        {fundingRefs && <label>Funding reference<select name="fundingReference" defaultValue={reference ?? ''}>
          <option value="">No linked funding reference</option>
          {fundingRefs.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <button className="button button-primary" type="submit">Save event</button>
      </form>
    </details>}
    {canWrite && <section className="card p-5 my-5">
      <h2>Registrations and check-in</h2>
      {register && <form className="flex flex-wrap items-end gap-3 my-4">
        <label>Find a contact by last name<input name="q" required maxLength={80} defaultValue={q} /></label>
        <button type="submit">Search contacts</button>
      </form>}
      {contacts?.error && <p role="alert">Contacts could not be loaded.</p>}
      {contacts?.data && (contacts.data.length ? <form action={action} className="flex flex-wrap items-end gap-3 my-4">
        <label>Contact<select aria-label="Contact" name="contact" required>{contacts.data.map(contact =>
          <option key={contact.id} value={contact.id}>{contact.first_name} {contact.last_name}</option>)}</select></label>
        <button name="action" value="register" type="submit">Register contact</button>
      </form> : <p>No matching contacts.</p>)}
      {registrations?.error ? <p role="alert">Registrations could not be loaded.</p> : registrations?.data?.length ? <ul>
        {registrations.data.map(row => <li className="follow-up-row" key={row.contact_id}>
          <p><Link href={`/contacts/${row.contact_id}`}>{row.contacts?.first_name} {row.contacts?.last_name}</Link>
            {' · '}{row.checked_in_at ? 'Checked in' : row.cancelled_at ? 'Cancelled' : 'Registered'}</p>
          {edit && !row.checked_in_at && !row.cancelled_at && <form className="flex flex-wrap gap-2" action={action}>
            <input type="hidden" name="contact" value={row.contact_id} />
            <button type="submit" name="action" value="check-in">Check in</button>
            <button type="submit" name="action" value="cancel">Cancel registration</button>
          </form>}
        </li>)}
      </ul> : <p>No registrations yet.</p>}
    </section>}
    {documents?.data?.length ? <section className="card p-5 my-4"><h2>Event documents</h2><ul>
      {documents.data.map(record => <li key={record.id}><Link href={`/documents/${record.id}`}>{record.name}</Link></li>)}
    </ul></section> : null}
    {funding?.data?.length ? <section className="card p-5 my-4"><h2>Linked funding</h2><ul>
      {funding.data.map(record => <li key={record.id}><Link href={`/giving/${record.id}`}>{record.organization_name || record.contact_name || 'Funding commitment'}</Link></li>)}
    </ul></section> : null}
  </Shell>;
}
