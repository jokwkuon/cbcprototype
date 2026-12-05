import { Administration } from './administration';
import { Shell } from '../../components/shell';
import { DetailFields } from '../../components/fields';
import { PageHeader } from '../../components/ui';
import { Icon } from '../../components/icons';
import { crmContext } from '../../lib/crm-context';
import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { signOut } from '../actions';

export default async function Settings({ searchParams }: { searchParams: Promise<{ access?: string }> }) {
  const [{ access }, { user, profile }, workspaces] = await Promise.all([
    searchParams, crmContext(), assignedWorkspaces(),
  ]);

  return <Shell>
    <PageHeader title="Settings" />
    <div className="settings-layout">
      <section className="card p-6">
        <div className="section-title"><h2>Your account</h2><Icon name="contacts"/></div>
        <DetailFields fields={[
          ['Email', user.email || 'Email unavailable'],
          ['Account status', profile.is_active ? 'Active' : 'Inactive'],
        ]}/>
        <form className="mt-6 pt-5 border-t" action={signOut}><button className="button">Sign out</button></form>
      </section>
      <section className="card p-6">
        <div className="section-title"><h2>Your workspaces</h2><Icon name="settings"/></div>
        {workspaces.length ? <ul>{workspaces.map(workspace =>
          <li key={workspace.slug}>{workspace.name}</li>
        )}</ul> : <p>No workspaces have been assigned to you.</p>}
      </section>
    </div>
    <Administration notice={access}/>
  </Shell>;
}
