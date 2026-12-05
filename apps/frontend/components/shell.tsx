import {isolatedLocalBackend} from '../lib/deployment';
import {crmContext} from '../lib/crm-context';
import {assignedWorkspaces} from '../lib/assigned-workspaces';
import {Workspace} from './workspace';
export async function Shell({children,workspace}:{children:React.ReactNode;workspace?:string}){
 const {user,profile,client,canWrite}=await crmContext();
 const [workspaces, finance] = await Promise.all([
   assignedWorkspaces(),
   ['admin','finance'].includes(profile.role) ? client.rpc('finance_access', { capability: 'create' }) : null,
 ]);
 const selected = workspaces.find(item => item.slug === workspace);
 const actions: [string,string][] = [];
 const canCreate = (slug: string) => workspaces.some(item => item.slug === slug && item.capabilities.includes('create'));
 if (selected?.slug === 'events' && canWrite && canCreate('events')) actions.push(['/events?manage=1#manage-events', 'Event']);
 if (selected?.slug === 'mentorship' && canWrite && canCreate('mentorship')) actions.push(['/mentorship/new', 'Mentor pairing']);
 if ((!selected || selected.slug === 'finance') && finance?.data === true) actions.push(['/giving/new', 'Contribution']);
 if ((!selected || selected.slug === 'operations') && canWrite) {
   actions.push(['/organizations/new', 'Organization'], ['/contacts/new', 'Contact']);
   if (canCreate('operations')) actions.push(['/activities/new', 'Activity']);
 }
 if (selected?.slug === 'membership' && canWrite) actions.push(['/membership/new', 'Membership']);
 const name=user?.user_metadata?.full_name||'CBC colleague';
 return <Workspace name={name} role={profile?.role||'Guest'} workspace={selected?.slug} actions={actions} workspaces={workspaces} localData={isolatedLocalBackend()}>{children}</Workspace>;
}
