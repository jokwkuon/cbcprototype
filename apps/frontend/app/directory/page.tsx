import Link from 'next/link';
import { Shell } from '../../components/shell';
import { PageHeader } from '../../components/ui';

const views = [
  { href: '/contacts', title: 'People', description: 'Find contacts and view their organizational relationships.' },
  { href: '/organizations', title: 'Organizations', description: 'Find companies, institutions and community partners.' },
  { href: '/membership', title: 'Memberships', description: 'Review membership records and historical terms.' },
];

export default function DirectoryPage() {
  return <Shell>
    <PageHeader title="Directory" />
    <div className="report-grid">
      {views.map(view => <Link className="report-tile card" href={view.href} key={view.href}>
        <h2>{view.title}</h2>
        <p>{view.description}</p>
      </Link>)}
    </div>
  </Shell>;
}
