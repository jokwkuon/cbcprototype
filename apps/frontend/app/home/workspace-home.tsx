import Link from 'next/link';
import { FinancialSummary } from '../../components/giving';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { businessToday } from '../../lib/activity-data';
import { money } from '../../lib/giving-validation';
import { localDate } from '../../lib/presentation';

const overview: Record<string, { description: string; links: [string, string][] }> = {
  scholarship: {description: 'Review scholarship programs, cohorts and recorded support.', links: [['Programs', '/programs'], ['Recipients', '/programs/recipients'], ['Scholarship report', '/reports/scholarship']]},
  fellowship: {description: 'Track cohort activity and participant follow-ups.', links: [['Cohorts', '/programs/cohorts'], ['Participants', '/programs/recipients']]},
  impact: {description: 'Review recorded participation and check what evidence is available for reporting.', links: [['Program records', '/programs'], ['Participation report', '/reports/scholarship']]},
  mentorship: {description: 'Review pairings, recorded check-ins and next actions.', links: [['Mentor pairings', '/mentorship'], ['Mentorship report', '/reports/mentorship']]},
  events: {description: 'Coordinate upcoming sessions and review recorded attendance.', links: [['Event calendar', '/events'], ['Attendance', '/analytics/events']]},
  membership: {description: 'Review current terms and follow up on renewals.', links: [['Membership records', '/membership'], ['Membership report', '/reports/membership']]},
  finance: {description: 'Track received cash, commitments and outstanding balances.', links: [['Funding records', '/giving'], ['Cash trends', '/analytics'], ['Financial report', '/reports/financial']]},
  leadership: {description: 'Review organizational activity, reporting and committee priorities.', links: [['Organization report', '/reports/executive'], ['All reports', '/reports']]},
  operations: {description: 'Coordinate team follow-ups and manage relationship activity.', links: [['Directory', '/directory'], ['Interactions', '/activities']]},
};

type Row = { id: string; name: string; href: string; detail?: string | null };

function WorkList({heading, rows, failed, empty, href, link}: {
  heading: string; rows: Row[]; failed: boolean; empty: string; href?: string; link?: string;
}) {
  return <section className="card home-panel">
    <div className="section-title"><h2>{heading}</h2>{href && <Link href={href}>{link ?? 'View records'}</Link>}</div>
    {failed ? <p role="alert">These records could not be loaded.</p> : rows.length ? <ul>{rows.map(item =>
      <li key={item.id} className="follow-up-row"><Link href={item.href}>{item.name}</Link>{item.detail && <p>{item.detail}</p>}</li>)}</ul> : <p>{empty}</p>}
  </section>;
}

export async function WorkspaceHome({ scope }: { scope: { slug: string; name: string; capabilities: string[] } }) {
  const { client, user, profile } = await crmContext();
  const slug = scope.slug;
  const page = overview[slug];
  const date = new Date().toISOString();
  const taskQuery = client.from('tasks').select('id,description,activity_id,due_date')
    .eq('workspace_slug', slug).is('completed_at', null).order('due_date', { nullsFirst: false }).order('id').limit(5);
  if (!['leadership','operations'].includes(slug)) taskQuery.eq('owner_id', user.id);
  const [tasks, events, programs, pairs, today, finance] = await Promise.all([
    taskQuery,
    slug === 'events' ? client.from('event_instances').select('id,name,starts_at,venue,event_seasons(name,event_series(name))')
      .eq('workspace_slug', slug).gte('starts_at', date).order('starts_at').order('id').limit(6)
      .overrideTypes<{ id: string; name: string; starts_at: string; venue: string | null; event_seasons: { name: string; event_series: { name: string } | null } | null }[], {merge:false}>() : null,
    ['scholarship','fellowship','impact'].includes(slug) ? client.from('programs').select('id,name')
      .eq('workspace_slug', slug).order('name').order('id').limit(6) : null,
    slug === 'mentorship' ? client.from('mentorship_details').select('id,mentor_name,mentee_name,next_action,action_due_date,checkins_completed')
      .order('action_due_date', { nullsFirst: false }).order('id').limit(6) : null,
    slug === 'membership' ? businessToday(client) : null,
    slug === 'finance' && ['admin','finance'].includes(profile.role) ? client.rpc('finance_access', { capability: 'view' }) : null,
  ]);
  const programIds = (programs?.data ?? []).map(program => program.id);
  const renewalEnd = today ? new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10) : '';
  const [cohorts, summaries, renewals, overdue, current, attendance, interactions] = await Promise.all([
    programIds.length ? client.from('program_cohorts').select('id,label,year,program_id').in('program_id', programIds).order('year', { ascending: false }).order('id').limit(6) : null,
    Promise.all(programIds.map(p_program_id => client.rpc('program_summary', {p_program_id}))),
    today ? client.from('membership_details').select('id,member_name,renewal_date').eq('status','Current term').gte('renewal_date', today).lte('renewal_date', renewalEnd).order('renewal_date').order('id').limit(5) : null,
    today ? client.from('membership_details').select('id,member_name,renewal_date').eq('status','Renewal overdue').lt('renewal_date', today).order('renewal_date').order('id').limit(5) : null,
    today ? client.from('membership_details').select('id', { count:'exact', head:true }).eq('status','Current term') : null,
    slug === 'events' ? client.from('event_attendance_summary').select('id,name,starts_at,reservations,checked_in').eq('workspace_slug', slug).order('starts_at',{ascending:false}).order('id').limit(5) : null,
    ['leadership','operations'].includes(slug) ? client.from('activities').select('id,purpose,activity_type,occurred_at').lte('occurred_at', date).order('occurred_at',{ascending:false}).order('id').limit(5) : null,
  ]);
  const renewalRows = (rows: {id:string;member_name:string;renewal_date:string}[] | null | undefined) =>
    (rows ?? []).map(row => ({id:row.id,name:row.member_name,href:`/membership/${row.id}`,detail:localDate(row.renewal_date)}));

  return <Shell workspace={slug}>
    <PageHeader title={scope.name} subtitle={page?.description} action={<Link className="button button-secondary" href="/home">All my work</Link>}/>
    <nav aria-label="Workspace links" className="action-row workspace-actions">
      {(page?.links ?? []).map(([label, href]) => <Link className="button" key={href} href={href}>{label}</Link>)}
      <Link className="button" href="/files">Documents</Link>
    </nav>
    {finance?.data === true && <FinancialSummary/>}
    {current && <div className="home-stat-grid"><Link href="/membership"><span>Current membership terms</span><strong>{current.count ?? 'Unavailable'}</strong></Link></div>}
    <div className="home-columns">
      {programs && <WorkList heading={slug === 'impact' ? 'Recorded participation by program' : 'Programs'} failed={!!programs.error} empty="No programs have been added to this workspace."
        rows={(programs.data ?? []).map((program,index) => {
          const summary = summaries[index]?.data;
          return {...program,href:`/programs/${program.id}`,detail: summary ?
            `${summary.participants} recorded participants${slug === 'scholarship' && summary.known_support !== null ? ` · ${money(summary.known_support)} recorded support` : ''}` : 'Participation unavailable'};
        })}/>}
      {programs && <WorkList heading="Cohorts" failed={!!cohorts?.error} empty="No cohorts have been recorded." rows={(cohorts?.data ?? []).map(row =>
        ({id:row.id,name:row.label,href:`/programs/cohorts/${row.id}`,detail:programs.data?.find(program=>program.id===row.program_id)?.name}))}/>}
      {pairs && <WorkList heading="Pairings and check-ins" failed={!!pairs.error} empty="No pairings are visible to your account."
        rows={(pairs.data ?? []).map(pair=>({id:pair.id,name:`${pair.mentor_name} and ${pair.mentee_name}`,href:`/mentorship/${pair.id}`,
          detail:`${pair.checkins_completed} recorded check-ins${pair.next_action ? ` · ${pair.next_action}` : ''}${pair.action_due_date ? ` · ${localDate(pair.action_due_date)}` : ''}`}))}/>}
      {renewals && <WorkList heading="Renewals in the next 30 days" failed={!!renewals.error} empty="No current terms are due in this period." href="/membership?renewals=1" rows={renewalRows(renewals.data)}/>}
      {overdue && <WorkList heading="Past renewal dates" failed={!!overdue.error} empty="No terms are past their recorded renewal date." rows={renewalRows(overdue.data)}/>}
      {events && <WorkList heading="Upcoming sessions" failed={!!events.error} empty="No upcoming events are scheduled." href="/events" rows={(events.data ?? []).map(event =>
        ({...event,href:`/events/${event.id}`,detail:[localDate(event.starts_at,true),event.event_seasons?.event_series?.name,event.event_seasons?.name,event.venue].filter(Boolean).join(' · ')}))}/>}
      {attendance && <WorkList heading="Recorded attendance" failed={!!attendance.error} empty="Attendance records are unavailable for this workspace." href="/analytics/events"
        rows={(attendance.data ?? []).map(event=>({...event,href:`/events/${event.id}`,detail:`${event.reservations} reserved · ${event.checked_in} checked in`}))}/>}
      <WorkList heading={slug === 'leadership' ? 'Committee priorities' : slug === 'operations' ? 'Team follow-ups' : 'Assigned to you'} failed={!!tasks.error} empty="No open follow-ups in this workspace."
        rows={(tasks.data ?? []).map(task=>({id:task.id,name:task.description,href:`/activities/${task.activity_id}`,detail:task.due_date && localDate(task.due_date)}))}/>
      {interactions && <WorkList heading="Recent relationship activity" failed={!!interactions.error} empty="No interactions have been recorded." href="/activities"
        rows={(interactions.data ?? []).map(row=>({id:row.id,name:row.purpose || row.activity_type,href:`/activities/${row.id}`,detail:localDate(row.occurred_at)}))}/>}
    </div>
  </Shell>;
}
