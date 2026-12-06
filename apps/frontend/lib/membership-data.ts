import { readAll } from './read-all';
import type { crmContext } from './crm-context';
type Client=Awaited<ReturnType<typeof crmContext>>['client'];
export type Membership={id:string;member_name:string;contact_id:string|null;member_organization_id:string|null;organization_id:string|null;linked_organization_id:string|null;organization_name:string|null;relationship_owner:string|null;membership_type:string;industry:string|null;start_date:string;renewal_date:string|null;fee:string|null;payment_status:string|null;notes:string|null;status:string;last_engagement:string|null;created_at:string;updated_at:string};
export async function membershipAccess(client:Client){
 const {data,error}=await client.from('workspace_assignments').select('capabilities').eq('workspace_slug','membership').maybeSingle();
 if(error)throw new Error('Membership access could not be checked.');
 const capabilities=new Set(data?.capabilities??[]);
 return {canView:capabilities.has('view'),canCreate:capabilities.has('create'),canEdit:capabilities.has('edit')};
}
export function memberships(client:Client){return readAll<Membership>((a,b)=>client.from('membership_details').select('*',{count:'exact'}).order('id').range(a,b));}
export async function membershipOptions(client:Client){
 const [contacts,organizations]=await Promise.all([
 readAll<{id:string;first_name:string;last_name:string;organization_id:string|null}>((a,b)=>client.from('contacts').select('id,first_name,last_name,organization_id',{count:'exact'}).order('id').range(a,b)),
 readAll<{id:string;name:string}>((a,b)=>client.from('organizations').select('id,name',{count:'exact'}).order('id').range(a,b))]);
 return {contacts:contacts.map(c=>({id:c.id,name:`${c.first_name} ${c.last_name}`,organizationId:c.organization_id})),organizations};
}
