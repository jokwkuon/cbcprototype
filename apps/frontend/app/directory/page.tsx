import { DirectoryRelationships } from './relationships';
import Link from 'next/link';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';

const views = [
  { href: '/contacts', title: 'People', description: 'Find contacts and view their organizational relationships.' },
  { href: '/organizations', title: 'Organizations', description: 'Find companies, institutions and community partners.' },
  { href: '/programs', title: 'Programs', description: 'Find cohorts, participants and program records.' },
  { href: '/interests', title: 'Sponsor interests', description: 'Review partnerships, sponsorship priorities and opportunities.' },
  { href: '/mentorship', title: 'Mentorship', description: 'Review pairings and check-ins you can access.' },
  { href: '/membership', title: 'Memberships', description: 'Review membership records and historical terms.' },
];

export default async function DirectoryPage({ searchParams }: {
  searchParams: Promise<{ classification?: string; q?: string; result?: string }>;
}) {
  const params = await searchParams;
  return <Shell>
    <PageHeader title="Directory" />
    <div className="report-grid directory-links">
      {views.map(view => <Link className="report-tile card" href={view.href} key={view.href}>
        <h2>{view.title}</h2>
        <p>{view.description}</p>
      </Link>)}
    </div>
    <DirectoryRelationships classification={params.classification} query={params.q} result={params.result}/>
  </Shell>;
}
