import Link from "next/link";
import { Shell } from "../../components/shell";
import { PageHeader } from "../../components/ui";
import { FinancialSummary,GivingTable } from "../../components/giving";
import { contributions,financeContext } from "../../lib/giving-data";
export default async function Giving({searchParams}:{searchParams:Promise<{q?:string;year?:string;balance?:string}>}) {
 const {q="",year,balance}=await searchParams,{client,financialReader,financialCreator}=await financeContext();
 if(!financialReader) return <Shell><PageHeader title="Sponsorship & Giving"/><p>This section requires approved Funding and Finance access.</p><Link href="/interests">Sponsor interests</Link></Shell>;
 const unpaid=balance==="outstanding";
 const records=(await contributions(client,undefined,true)).filter(c=>{
  const haystack=`${c.organization_name} ${c.contact_name} ${c.sponsorship_level} ${c.program_name} ${c.event_name} ${c.funding_status} ${c.payment_status} ${c.outstanding}`.toLowerCase();
  if(q && !haystack.includes(q.toLowerCase())) return false;
  if(unpaid) return c.contribution_type==="Cash" && ["Committed","Invoiced"].includes(c.funding_status) && Number(c.outstanding)>0;
  return true;
 });
 const selected=year&&/^\d{4}$/.test(year)&&Number(year)>=2?Number(year):undefined;
 return <Shell><PageHeader title="Sponsorship & Giving" subtitle="A commitment is a promise. Cash received is money that arrived. Outstanding is the unpaid balance on open cash commitments." action={financialCreator&&<div className="flex flex-wrap gap-2"><Link className="button button-secondary" href="/documents/import?target=contribution">Import from PDF</Link><Link className="button button-primary" href="/giving/new">+ Add contribution</Link></div>}/><nav aria-label="Funding views" className="mb-5 flex gap-4"><Link href="/interests">Sponsor interests</Link></nav><form className="my-5 flex gap-3"><input name="q" aria-label="Search giving" defaultValue={q} placeholder="Organization, contact, level or status"/><input name="year" aria-label="Reporting year" defaultValue={year} placeholder="Calendar year"/><select name="balance" aria-label="Balance" defaultValue={unpaid?"outstanding":""}><option value="">All balances</option><option value="outstanding">Outstanding cash</option></select><button>Apply</button></form>{unpaid&&<p className="pending-note">Showing open cash commitments that still have an unpaid balance. Fully received gifts and in-kind support are hidden. These amounts are not revenue.</p>}<FinancialSummary year={selected}/><div className="card"><GivingTable searchable={false} records={records}/></div><p className="my-3 text-sm">Search filters the listing, including payment status. Summary covers all contributions for the selected reporting year; pledge balances are all-time.</p></Shell>;
}
