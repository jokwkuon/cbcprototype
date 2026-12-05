import Link from 'next/link';
import { ActionQueue } from '../../components/action-queue';
import { FinancialSummary } from '../../components/giving';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { readAll } from '../../lib/read-all';
import { localDate } from '../../lib/presentation';

export default async function HomePage({ searchParams }: { searchParams: Promise<{ work?: string; workPage?: string; workspace?: string }> }) {
  const { client, canWrite, profile } = await crmContext();
  const { work, workPage, workspace } = await searchParams;
  if (workspace) {
    const selected = (await assignedWorkspaces()).find(item => item.slug === workspace);
    if (!selected) return <Shell><PageHeader title="Home"/><p>Workspace unavailable.</p><Link href="/home">All my work</Link></Shell>;
    if (selected.slug === 'finance' && selected.capabilities.includes('restricted')) return <Shell>
      <PageHeader title={selected.name} action={<Link href="/home">All my work</Link>}/>
      <FinancialSummary/>
    </Shell>;
    const pairings = await readAll<{ id: string; next_action: string; action_due_date: string | null }>(
      (from, to) => client.from('mentorship_pairs').select('id,next_action,action_due_date', { count: 'exact' })
        .eq('workspace_slug', selected.slug).not('next_action', 'is', null).order('id').range(from, to),
    ).catch(() => null);
    return <Shell>
      <PageHeader title={selected.name} action={<Link href="/home">All my work</Link>}/>
      <section className="card p-5"><h2>Recorded follow-ups</h2>
        {pairings === null ? <p role="alert">Follow-ups could not be loaded.</p>
          : pairings.length ? <ul>{pairings.slice(0, 5).map(pair => <li key={pair.id} className="follow-up-row">
            <Link href={`/mentorship/${pair.id}`}>{pair.next_action}</Link>
            {pair.action_due_date && <p>{localDate(pair.action_due_date)}</p>}
          </li>)}</ul> : <p>No scoped follow-ups are available.</p>}
      </section>
    </Shell>;
  }
  const scope = work === 'team' || work === 'unassigned' ? work : 'mine';
  const finance = (profile.role === 'finance' || profile.role === 'admin')
    && (await client.rpc('finance_access', { capability: 'create' })).data === true;
  const now = new Date().toISOString();
  const [{ data: activities, error }, events] = await Promise.all([
    client.from('activities').select('id,purpose,activity_type,occurred_at')
      .lte('occurred_at', now).order('occurred_at', { ascending: false }).order('id').limit(4),
    client.from('event_instances').select('id,name,starts_at').gte('starts_at', now)
      .order('starts_at').order('id').limit(4),
  ]);

  return <Shell>
    <PageHeader title="Home" subtitle={finance ? 'Review funding and upcoming work.' : 'See your upcoming work and recent interactions.'} />
    <div className="dashboard-quick">
      {canWrite && <Link className="button button-primary" href="/activities/new">Log an interaction</Link>}
      {finance && <Link className="button button-primary" href="/giving/new">Record a contribution</Link>}
      <Link className="button" href={finance ? '/reports/financial' : '/directory'}>{finance ? 'Financial report' : 'Find a relationship'}</Link>
    </div>
    <div className="home-columns">
      <ActionQueue compact scope={scope} requestedPage={workPage} home />
      <div>
      <section className="card p-5 my-5">
        <div className="section-title"><h2>Upcoming events</h2><Link href="/events">All events</Link></div>
        {events.error ? <p role="alert">Upcoming events could not be loaded.</p> : events.data?.length ? <ul>
          {events.data.map(event => <li className="follow-up-row" key={event.id}>
            <Link href={`/events/${event.id}`}>{event.name}</Link><p>{localDate(event.starts_at)}</p>
          </li>)}
        </ul> : <p>No upcoming events.</p>}
      </section>
      <section className="card p-5 my-5">
        <div className="section-title"><h2>Recent interactions</h2><Link href="/activities">View activities</Link></div>
        {error ? <p role="alert">Recent interactions could not be loaded.</p> : activities?.length ? <ul>
          {activities.map(activity => <li className="follow-up-row" key={activity.id}>
            <Link href={`/activities/${activity.id}`}>{activity.purpose || activity.activity_type}</Link>
            <p>{localDate(activity.occurred_at)}</p>
          </li>)}
        </ul> : <p>No recent interactions.</p>}
      </section>
      </div>
    </div>
  </Shell>;
}
