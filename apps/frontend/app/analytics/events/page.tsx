import Link from 'next/link';
import { RecordedChart } from '../../../components/recorded-chart';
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
    {error ? <p role="alert">Event attendance could not be loaded.</p> : data.length ? <>
      <section className="card home-panel mb-4">
        <h2>Check-ins at recent events</h2>
        <RecordedChart label="Recorded check-ins for the six most recent results" rows={data.slice(0,6).map(event => ({
          label: `${event.name} · ${localDate(event.starts_at)}`, value: event.checked_in, display: String(event.checked_in),
        }))}/>
      </section>
      <div className="table-scroll report-values hidden sm:block">
      <table><thead><tr><th>Event</th><th>Reserved</th><th>Checked in</th><th>Cancelled</th></tr></thead>
        <tbody>{data.map(event => <tr key={event.id}>
          <td><Link href={`/events/${event.id}`}>{event.name}</Link><p>{localDate(event.starts_at)} · {event.category}</p></td>
          <td>{event.reservations}</td><td>{event.checked_in}</td><td>{event.cancellations}</td>
        </tr>)}</tbody>
      </table>
      </div>
      <ul className="grid gap-3 sm:hidden" aria-label="Event attendance results">{data.map(event =>
        <li className="card p-4" key={event.id}>
          <Link href={`/events/${event.id}`} className="font-semibold">{event.name}</Link>
          <p>{localDate(event.starts_at)} · {event.category}</p>
          <dl className="grid grid-cols-3 gap-2 mt-3 text-sm">
            <div><dt>Reserved</dt><dd className="font-semibold">{event.reservations}</dd></div>
            <div><dt>Checked in</dt><dd className="font-semibold">{event.checked_in}</dd></div>
            <div><dt>Cancelled</dt><dd className="font-semibold">{event.cancellations}</dd></div>
          </dl>
        </li>)}
      </ul>
    </> : <p>No event attendance records are available for this view.</p>}
    <p className="mt-4">Reservations include check-ins and exclude cancellations.</p>
  </Shell>;
}
