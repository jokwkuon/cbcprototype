import { money } from "../../../lib/giving-validation";
import { RecordHeader } from "../../../components/record-header";
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '../../../components/shell';
import { DetailFields } from '../../../components/fields';
import { RelatedPrograms } from '../../../components/programs';
import { crmContext,ownerLabel } from '../../../lib/crm-context';
import { memberships, membershipAccess } from '../../../lib/membership-data';
export default async function MembershipDetail({params}:{params:Promise<{id:string}>}){
 const {id}=await params,{client,canWrite}=await crmContext(),access=await membershipAccess(client);if(!access.canView)return <Shell><p role="status">Membership workspace access is not assigned. Contact an administrator.</p></Shell>;const canEdit=canWrite&&access.canEdit,canCreate=canWrite&&access.canCreate;const rows=await memberships(client),r=rows.find(x=>x.id===id);if(!r)notFound();
 const history=rows.filter(x=>r.contact_id?x.contact_id===r.contact_id:x.member_organization_id===r.member_organization_id).sort((a,b)=>b.start_date.localeCompare(a.start_date));
 return <Shell><RecordHeader statusDomain="membership" name={r.member_name} subtitle={`${r.membership_type} · Membership term`} status={r.status} back="/membership" backLabel="Membership" editHref={canEdit?`/membership/${id}/edit`:undefined} editLabel="Edit membership"/>
 {canCreate&&<Link className="button button-primary" href={`/membership/${id}/renew`}>Renew membership</Link>}
 <section className="card my-5 p-5"><DetailFields fields={[
 ['Member',<Link key="member" href={r.contact_id?`/contacts/${r.contact_id}`:`/organizations/${r.member_organization_id}`}>{r.member_name}</Link>],['Membership Type',r.membership_type],['Organization',r.linked_organization_id?<Link href={`/organizations/${r.linked_organization_id}`}>{r.organization_name}</Link>:'Unlinked'],['Industry',r.industry],['Start Date',r.start_date],['Renewal Date',r.renewal_date],['Membership Fee',r.fee===null?'Unknown':`${money(r.fee)} (planning metadata)`],['Payment Status',r.payment_status||'Unknown — manual label'],['Status',`${r.status} — provisional date convention; payment independent`],['Events Attended','Definition pending — event attendance workflow unavailable'],['Last Engagement',r.last_engagement||'No linked past interaction'],['Engagement Score','Definition pending'],['Renewal Risk','Definition pending'],['Relationship Owner',await ownerLabel(client,r.relationship_owner)],['Notes',r.notes],['Created',r.created_at],['Updated',r.updated_at]]}/></section>
 <h2>Program Participation</h2><RelatedPrograms {...(r.contact_id?{contact:r.contact_id}:{organization:r.member_organization_id!})}/>
 <h2 className="mt-5 font-bold">Membership history (recorded terms)</h2><ul>{history.map(x=><li key={x.id}><Link href={`/membership/${x.id}`}>{x.start_date} — {x.membership_type} — {x.status}</Link></li>)}</ul><p>Organization participation includes explicitly affiliated recipients. No automatic renewal or payment recognition.</p></Shell>;
}
