import Link from 'next/link';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { localDate } from '../../lib/presentation';
import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { createEventRecord } from './actions';

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ season?: string; series?: string; result?: string; manage?: string }> }) {
  const { client, canWrite, profile } = await crmContext();
  const { season, series: seriesFilter, result, manage } = await searchParams;
  const [categories, series, seasons, scopes] = await Promise.all([
    client.from('event_categories').select('id,name').order('name'),
    client.from('event_series').select('id,name,category_id').order('name'),
    client.from('event_seasons').select('id,name,series_id').order('name'),
    assignedWorkspaces(),
  ]);
  const messages: Record<string, string> = {
    'created-category': 'Event category added.',
    'created-series': 'Event series added.',
    'created-season': 'Event season added.',
    'created-event': 'Event added.',
  };
  const success = result && Object.hasOwn(messages, result) ? messages[result] : null;
  const selected = seasons.data?.find(row => row.id === season);
  let eventQuery = client.from('event_instances').select('id,name,starts_at,venue,season_id')
    .order('starts_at', { ascending: false }).order('id').limit(100);
  const selectedSeries = series.data?.find(row=>row.id===seriesFilter);
  const seasonIds = seasons.data?.filter(row=>row.series_id===selectedSeries?.id).map(row=>row.id) ?? [];
  if (selectedSeries && seasonIds.length) eventQuery = eventQuery.in('season_id', seasonIds);
  if (selected) eventQuery = eventQuery.eq('season_id', selected.id);
  const events = selectedSeries && !seasonIds.length ? {data:[], error:null} : await eventQuery;
  const eventsScope = scopes.find(scope=>scope.slug==='events');
  const categoryName = new Map(categories.data?.map(row=>[row.id,row.name]));
  const seriesCategories = new Map(series.data?.map(row=>[row.id,categoryName.get(row.category_id)]));
  const seasonCategory = new Map(seasons.data?.map(row=>[row.id,seriesCategories.get(row.series_id)]));
  const seriesNames = new Map(series.data?.map(row => [row.id, row.name]));
  const seasonNames = new Map(seasons.data?.map(row => [row.id, `${seriesNames.get(row.series_id)} · ${row.name}`]));
  const options = (rows: { id: string; name: string }[]) =>
    rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>);

  return <Shell>
    <PageHeader title="Events" subtitle="Browse sessions by series and season." />
    {success && <p role="status">{success}</p>}
    {result && !success && <p role="alert">The event record could not be saved. Check its fields and try again.</p>}
    {(categories.error || series.error || seasons.error || events.error) ? <p role="alert">Event records could not be loaded.</p> : <>
      <form className="flex flex-wrap items-end gap-3 my-5">
        <label>Filter by series<select name="series" defaultValue={selectedSeries?.id ?? ''}><option value="">All series</option>
          {options(series.data ?? [])}</select></label>
        <label>Season<select aria-label="Season" name="season" defaultValue={selected?.id ?? ''}><option value="">All seasons</option>
          {options(Array.from(seasonNames, ([id, name]) => ({ id, name })))}</select></label>
        <button type="submit">Apply</button>
      </form>
      {events.data?.length ? <ul className="card event-list">
        {events.data.map(event => <li key={event.id} className="follow-up-row">
          <div><Link href={`/events/${event.id}`}><strong>{event.name}</strong></Link>
          <p>{localDate(event.starts_at, true)} · {seasonNames.get(event.season_id)}{event.venue ? ` · ${event.venue}` : ''}</p></div><span className="pill pill-neutral">{seasonCategory.get(event.season_id) || 'Event'}</span>
        </li>)}
      </ul> : <p>No events in this view.</p>}
      {canWrite && <details className="card p-5 mt-5" id="manage-events" open={Boolean(success) || manage === '1'}>
        <summary>Manage event records</summary>
        <div className="report-grid mt-4">
          {profile.role === 'admin' && <form action={createEventRecord} className="flex flex-col gap-3">
            <input type="hidden" name="kind" value="category" />
            <label>New category<input name="name" required maxLength={120} /></label>
            <button type="submit">Add category</button>
          </form>}
          <form action={createEventRecord} className="flex flex-col gap-3">
            <input type="hidden" name="kind" value="series" />
            <label>Series name<input name="name" required maxLength={160} /></label>
            <label>Category<select aria-label="Category" name="parent" required>{options(categories.data ?? [])}</select></label>
            <button type="submit">Add series</button>
          </form>
          <form action={createEventRecord} className="flex flex-col gap-3">
            <input type="hidden" name="kind" value="season" />
            <label>Season name<input name="name" required maxLength={100} /></label>
            <label>Series<select aria-label="Series" name="parent" required>{options(series.data ?? [])}</select></label>
            <button type="submit" disabled={!series.data?.length}>Add season</button>
          </form>
          {eventsScope?.capabilities.includes('create') && <form action={createEventRecord} className="flex flex-col gap-3">
            <input type="hidden" name="kind" value="event" />
            <label>Event name<input name="name" required maxLength={160} /></label>
            <label>Event season<select aria-label="Event season" name="parent" required>{options(Array.from(seasonNames, ([id, name]) => ({ id, name })))}</select></label>
            <label>Start time (UTC)<input type="datetime-local" name="startsAt" required /></label>
            <label>Venue<input name="venue" maxLength={240} /></label>
            <label>Capacity<input type="number" name="capacity" min={0} max={999999999} /></label>
            <button type="submit" disabled={!seasons.data?.length}>Add event</button>
          </form>}
        </div>
      </details>}
    </>}
  </Shell>;
}
