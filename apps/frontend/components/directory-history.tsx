import Link from 'next/link';
import { crmContext } from '../lib/crm-context';

export async function DirectoryHistory({ id, kind }: { id: string; kind: 'contact' | 'organization' }) {
  const { client } = await crmContext();
  const key = kind === 'contact' ? 'contact_id' : 'organization_id';
  const [labels, affiliations] = await Promise.all([
    client.from('directory_classifications').select('classification').eq(key,id).order('classification'),
    client.from('contact_affiliations')
      .select('id,contact_id,organization_id,relationship,started_on,ended_on,contacts(first_name,last_name),organizations(name)')
      .eq(key,id).order('started_on', { ascending: false }).limit(50)
      .overrideTypes<{ id: string; contact_id: string; organization_id: string; relationship: string; started_on: string | null; ended_on: string | null;
        contacts: { first_name: string; last_name: string } | null; organizations: { name: string } | null }[], { merge: false }>(),
  ]);
  if (!labels.data?.length && !affiliations.data?.length) return null;
  return <section className="card p-5 my-5">
    <h2>Directory history</h2>
    {!!labels.data?.length && <p>{labels.data.map(item => item.classification).join(' · ')}</p>}
    {!!affiliations.data?.length && <ul>{affiliations.data.map(item => {
      const label = kind === 'contact' ? item.organizations?.name
        : [item.contacts?.first_name,item.contacts?.last_name].filter(Boolean).join(' ');
      const href = kind === 'contact' ? `/organizations/${item.organization_id}` : `/contacts/${item.contact_id}`;
      return <li className="follow-up-row" key={item.id}><Link href={href}>{label || 'Linked record'}</Link>
        <p>{item.relationship}{item.started_on && ` · From ${item.started_on}`}{item.ended_on && ` · Ended ${item.ended_on}`}</p></li>;
    })}</ul>}
  </section>;
}
