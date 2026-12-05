import Link from 'next/link';
import { FinancialSummary } from '../../components/giving';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { localDate } from '../../lib/presentation';

const destinations: Record<string, { label: string; href: string }[]> = {
  scholarship: [{ label: 'Programs', href: '/programs' }, { label: 'Recipients', href: '/programs/recipients' }, { label: 'Scholarship report', href: '/reports/scholarship' }],
  mentorship: [{ label: 'Mentor pairings', href: '/mentorship' }, { label: 'Mentorship report', href: '/reports/mentorship' }],
  fellowship: [{ label: 'Programs', href: '/programs' }, { label: 'Participants', href: '/programs/recipients' }],
  impact: [{ label: 'Programs', href: '/programs' }, { label: 'Reports', href: '/reports' }],
  events: [{ label: 'Event calendar', href: '/events' }],
  membership: [{ label: 'Membership records', href: '/membership' }, { label: 'Membership report', href: '/reports/membership' }],
  finance: [{ label: 'Commitments and receipts', href: '/giving' }, { label: 'Financial report', href: '/reports/financial' }],
  leadership: [{ label: 'Organization report', href: '/reports/executive' }, { label: 'Reports', href: '/reports' }],
  operations: [{ label: 'Directory', href: '/directory' }, { label: 'Interactions', href: '/activities' }],
};

type Item = { id: string; name: string; href: string; date?: string | null };

export async function WorkspaceHome({ scope }: { scope: { slug: string; name: string; capabilities: string[] } }) {
  const { client, user } = await crmContext();
  const slug = scope.slug;
  const now = new Date().toISOString();
  const [tasks, events, programs, pairs] = await Promise.all([
    client.from('tasks').select('id,description,activity_id,due_date').eq('workspace_slug', slug)
      .eq('owner_id', user.id).is('completed_at', null).order('due_date', { nullsFirst: false }).limit(4),
    client.from('event_instances').select('id,name,starts_at').eq('workspace_slug', slug)
      .gte('starts_at', now).order('starts_at').limit(4),
    ['scholarship','fellowship','impact'].includes(slug) ? client.from('programs').select('id,name')
      .eq('workspace_slug', slug).order('name').limit(6) : null,
    slug === 'mentorship' ? client.from('mentorship_pairs').select('id,next_action,action_due_date')
      .eq('workspace_slug', slug).not('next_action', 'is', null).order('action_due_date', { nullsFirst: false }).limit(4) : null,
  ]);
  const list = (heading: string, items: Item[], failed: boolean, empty: string) => <section className="card p-5">
    <h2>{heading}</h2>
    {failed ? <p role="alert">These records could not be loaded.</p> : items.length ? <ul>{items.map(item =>
      <li key={item.id} className="follow-up-row"><Link href={item.href}>{item.name}</Link>
        {item.date && <p>{localDate(item.date)}</p>}</li>)}</ul> : <p>{empty}</p>}
  </section>;
  return <Shell>
    <PageHeader title={scope.name} action={<Link href="/home">All my work</Link>}/>
    <nav aria-label="Workspace links" className="dashboard-quick">
      {(destinations[slug] ?? []).map(item => <Link className="button" key={item.href} href={item.href}>{item.label}</Link>)}
      <Link className="button" href="/files">Documents</Link>
    </nav>
    {slug === 'finance' && scope.capabilities.includes('restricted') && <FinancialSummary/>}
    <div className="grid gap-4 lg:grid-cols-2">
      {programs && list('Programs', (programs.data ?? []).map(program => ({...program, href: `/programs/${program.id}`})), !!programs.error, 'No programs have been added to this workspace.')}
      {pairs && list('Mentorship follow-ups', (pairs.data ?? []).map(pair => ({id: pair.id, name: pair.next_action, href: `/mentorship/${pair.id}`, date: pair.action_due_date})), !!pairs.error, 'No mentorship follow-ups are due.')}
      {list('Assigned to you', (tasks.data ?? []).map(task => ({id: task.id, name: task.description, href: `/activities/${task.activity_id}`, date: task.due_date})), !!tasks.error, 'You have no open follow-ups in this workspace.')}
      {list('Upcoming events', (events.data ?? []).map(event => ({...event, href: `/events/${event.id}`, date: event.starts_at})), !!events.error, 'No upcoming events in this workspace.')}
    </div>
  </Shell>;
}
