import {localDate} from '../../lib/presentation';
import { DataTable } from "../../components/data-table";
import Link from 'next/link';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';
import { crmContext } from '../../lib/crm-context';
import { memberships, membershipAccess } from '../../lib/membership-data';
export default async function MembershipPage({searchParams}:{searchParams:Promise<{q?:string;renewals?:string}>}){
 const {client,canWrite}=await crmContext(),access=await membershipAccess(client),s=await searchParams;let rows;
 if(!access.canView)return <Shell><PageHeader title="Membership"/><p role="status">Membership workspace access is not assigned. Contact an administrator.</p></Shell>;
 const canCreate=canWrite&&access.canCreate,canEdit=canWrite&&access.canEdit;
 try{rows=await memberships(client);}catch{return <Shell><PageHeader title="Membership"/><p role="alert">Membership unavailable. <Link href="/membership">Retry</Link></p></Shell>;}
 const {data:today,error}=await client.rpc('activity_today');
 if(error)return <Shell><p role="alert">Membership date scope unavailable. Retry.</p></Shell>;
 const end=new Date(`${today}T12:00:00Z`);end.setUTCDate(end.getUTCDate()+30);
 const filtered=rows.filter(r=>(!s.q||`${r.member_name} ${r.organization_name??''} ${r.membership_type} ${r.industry??''}`.toLowerCase().includes(s.q.toLowerCase()))&&(!s.renewals||(r.renewal_date!==null&&r.renewal_date>=today&&r.renewal_date<=end.toISOString().slice(0,10))));
 return <Shell><PageHeader title="Membership" subtitle="Membership terms, renewal dates and payment records" action={canCreate?<Link href="/membership/new">Create membership</Link>:undefined}/>
 <form className="mb-5 flex flex-wrap gap-3"><label>Search<input name="q" defaultValue={s.q}/></label><label><input type="checkbox" name="renewals" value="1" defaultChecked={Boolean(s.renewals)}/>Renewals in next 30 days (inclusive)</label><button>Apply filters</button></form>
 <p>{filtered.length} matching membership records. Repeated terms are separate records.</p><DataTable filterable={false} searchable={false} label="Memberships" emptyMessage="No memberships found." columns={[{key:'member',label:'Member'},{key:'type',label:'Type'},{key:'organization',label:'Organization'},{key:'start',label:'Term starts'},{key:'status',label:'Status'},{key:'renewal',label:'Renewal'},{key:'payment',label:'Payment'}]} rows={filtered.map(r=>({id:r.id,href:`/membership/${r.id}`,editHref:canEdit?`/membership/${r.id}/edit`:undefined,cells:{member:{text:r.member_name,href:`/membership/${r.id}`,kind:'identity',hint:r.membership_type},type:{text:r.membership_type},organization:{text:r.organization_name||'Unlinked'},start:{text:r.start_date,kind:'date'},status:{text:r.status,kind:'status',statusDomain:'membership'},renewal:r.status==='Current term'&&r.renewal_date&&r.renewal_date>=today&&r.renewal_date<=end.toISOString().slice(0,10)?{text:'Renewal approaching',kind:'status',statusDomain:'membership',hint:localDate(r.renewal_date),sortValue:r.renewal_date}:{text:r.renewal_date,kind:'date'},payment:{text:r.payment_status||'Unknown',kind:'status',statusDomain:'payment'}}}))}/></Shell>;
}
