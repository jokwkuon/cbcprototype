import Link from 'next/link';
import { Shell } from '../../../components/shell';
import { PageHeader } from '../../../components/ui';
import { crmContext } from '../../../lib/crm-context';
import { localDate } from '../../../lib/presentation';

export default async function EventAnalytics({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const { client } = await crmContext();
  const { category } = await searchParams;
  const filter = typeof category === 'string' ? category.trim().slice(0, 120) : '';
  let query = client.from('event_attendance_summary').select('id,name,starts_at,category,reservations,checked_in,cancellations')
    .order('starts_at', { ascending: false }).order('id').limit(100);
  if (filter) query = query.eq('category', filter);
  let exportQuery = client.from('event_attendance_exports').select('id').limit(1);
  if (filter) exportQuery = exportQuery.eq('category', filter);
  const [{ data, error }, categories, exports] = await Promise.all([
    query, client.from('event_categories').select('name').order('name'), exportQuery,
  ]);
  const suffix = filter ? '?category=' + encodeURIComponent(filter) : '';
  return <Shell>
    <PageHeader title="Event attendance" action={exports.data?.length ? <a className="button" href={'/analytics/events/export' + suffix}>Export CSV</a> : undefined}/>
    <form className="flex flex-wrap gap-3 items-end my-4">
      <label>Event category<select name="category" defaultValue={filter}><option value="">All categories</option>
        {categories.data?.map(item => <option key={item.name}>{item.name}</option>)}
      </select></label><button className="button">Apply filter</button>
    </form>
    {error ? <p role="alert">Event attendance could not be loaded.</p> : data.length ? <div className="table-scroll report-values">
      <table><thead><tr><th>Event</th><th>Reserved</th><th>Checked in</th><th>Cancelled</th></tr></thead>
        <tbody>{data.map(event => <tr key={event.id}>
          <td><Link href={`/events/${event.id}`}>{event.name}</Link><p>{localDate(event.starts_at)} · {event.category}</p></td>
          <td>{event.reservations}</td><td>{event.checked_in}</td><td>{event.cancellations}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>No event attendance records are available for this view.</p>}
    <p className="mt-4">Reservations include check-ins and exclude cancellations.</p>
  </Shell>;
}
