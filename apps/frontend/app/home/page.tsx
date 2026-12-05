import Link from 'next/link';
import { ActionQueue } from '../../components/action-queue';
import { RecordedChart } from '../../components/recorded-chart';
import { WorkspaceHome } from './workspace-home';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { businessToday } from '../../lib/activity-data';
import { money } from '../../lib/giving-validation';
import { localDate } from '../../lib/presentation';

export default async function HomePage({ searchParams }: { searchParams: Promise<{ work?: string; workPage?: string; workspace?: string }> }) {
  const [{ client, canWrite, profile, user }, workspaces, { work, workPage, workspace }] = await Promise.all([
    crmContext(), assignedWorkspaces(), searchParams,
  ]);
  if (workspace) {
    const selected = workspaces.find(item => item.slug === workspace);
    if (!selected) return <Shell><PageHeader title="Home"/><p>Workspace unavailable.</p><Link href="/home">All my work</Link></Shell>;
    return <WorkspaceHome scope={selected}/>;
  }
  const scope = work === 'team' || work === 'unassigned' ? work : 'mine';
  const has = (slug: string, capability = 'view') => workspaces.some(item => item.slug === slug && item.capabilities.includes(capability));
  const leadership = has('leadership');
  const financeRole = ['admin', 'finance'].includes(profile.role);
  const now = new Date().toISOString();
  const [today, finance, financeWrite, upcoming, followUps, membership, participation] = await Promise.all([
    businessToday(client),
    financeRole ? client.rpc('finance_access', { capability: 'view' }) : null,
    financeRole ? client.rpc('finance_access', { capability: 'create' }) : null,
    client.from('event_instances').select('id,name,starts_at,venue', { count: 'exact' }).gte('starts_at', now).order('starts_at').order('id').limit(4),
    client.from('follow_ups').select('id', { count: 'exact', head: true }).eq('owner_id', user.id).is('completed_at', null),
    leadership || has('membership') ? client.from('membership_details').select('id', { count: 'exact', head: true }).eq('status', 'Current term') : null,
    leadership || ['scholarship', 'fellowship', 'impact'].some(slug => has(slug, 'restricted')) ? client.rpc('program_summary') : null,
  ]);
  const from = `${today.slice(0, 4)}-01-01`;
  const cash = finance?.data === true ? await client.rpc('cash_received_by_month', { period_start: from, period_end: today }) : null;
  const cashRows = (cash?.data ?? []) as { month: string; amount: string }[];
  const stats = [
    { label: 'My open follow-ups', value: followUps.count, href: '#upcoming-work' },
    { label: 'Upcoming events', value: upcoming.count, href: '/events' },
    ...(membership ? [{ label: 'Current membership terms', value: membership.count, href: '/membership' }] : []),
    ...(participation ? [{ label: 'Visible program enrollments', value: participation.data?.enrollments ?? null, href: '/programs' }] : []),
  ];
  const firstName = typeof user.user_metadata.full_name === 'string' ? user.user_metadata.full_name.trim().split(/\s+/)[0] : '';

  return <Shell>
    <PageHeader title="Home" />
    <section className="home-welcome">
      <div><h2>{firstName ? `Welcome, ${firstName}` : 'Welcome to CBC'}</h2><p>{leadership ? 'Review organization activity and the work assigned to you.' : 'See what’s coming up and pick up where you left off.'}</p></div>
      <div className="action-row">
        {canWrite && has('operations', 'create') && <Link className="button" href="/activities/new">Log an interaction</Link>}
        {financeWrite?.data === true && <Link className="button button-primary" href="/giving/new">Record a contribution</Link>}
        {financeWrite?.data !== true && <Link className="button button-primary" href="/directory">Browse directory</Link>}
      </div>
    </section>
    <div className="home-stat-grid" aria-label="Workspace overview">{stats.map(stat =>
      <Link key={stat.label} href={stat.href}><span>{stat.label}</span><strong>{stat.value ?? 'Unavailable'}</strong></Link>)}
    </div>
    <div className="home-columns">
      <div id="upcoming-work"><ActionQueue compact scope={scope} requestedPage={workPage} home /></div>
      <section className="card home-panel">
        <div className="section-title"><h2>Upcoming events</h2><Link href="/events">All events</Link></div>
        {upcoming.error ? <p role="alert">Upcoming events could not be loaded.</p> : upcoming.data?.length ? <ul>
          {upcoming.data.map(event => <li className="follow-up-row" key={event.id}>
            <Link href={`/events/${event.id}`}>{event.name}</Link><p>{localDate(event.starts_at, true)}{event.venue && ` · ${event.venue}`}</p>
          </li>)}
        </ul> : <p>No upcoming events are visible to your account. <Link href="/events">Open the event calendar</Link>.</p>}
      </section>
    </div>
    {cash && <section className="card home-panel mt-4">
      <div className="section-title"><h2>Cash received</h2><Link href="/analytics">Open Analytics</Link></div>
      <p>{localDate(from)} – {localDate(today)}</p>
      {cash.error ? <p role="alert">Cash receipts could not be loaded.</p> : cashRows.length ?
        <RecordedChart label="Monthly cash received" rows={cashRows.map(row => ({label: localDate(row.month + '-01').replace(/ \d+,/, ''), value: Number(row.amount), display: money(row.amount)}))}/>
        : <p>No cash receipts recorded in this period.</p>}
    </section>}
  </Shell>;
}
