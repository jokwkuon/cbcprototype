import {isolatedLocalBackend} from '../lib/deployment';
import {crmContext} from '../lib/crm-context';
import {assignedWorkspaces} from '../lib/assigned-workspaces';
import {Workspace} from './workspace';
export async function Shell({children}:{children:React.ReactNode}){
 const {user,profile,canWrite}=await crmContext();
 const workspaces=await assignedWorkspaces();
 const name=user?.user_metadata?.full_name||'CBC colleague';
 return <Workspace name={name} role={profile?.role||'Guest'} canWrite={canWrite} workspaces={workspaces} localData={isolatedLocalBackend()}>{children}</Workspace>;
}
