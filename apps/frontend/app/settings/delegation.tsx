import { assignedWorkspaces } from '../../lib/assigned-workspaces';
import { crmContext } from '../../lib/crm-context';
import { manageAccess } from './actions';

export async function Delegation({ notice }: { notice?: string }) {
  const { client } = await crmContext();
  const scopes = (await assignedWorkspaces()).filter(workspace => workspace.capabilities.includes('manage_members'));
  if (scopes.length === 0) return null;
  const lists = await Promise.all(scopes.map(scope => client.rpc('workspace_member_candidates', { scope: scope.slug })));
  return <section className="card p-6 my-5" id="administration">
    <h2>Workspace members</h2>
    <p>Give existing CBC users viewing access to a workspace you manage.</p>
    {notice === 'saved' && <p role="status">Access updated.</p>}
    {notice === 'failed' && <p role="alert">The change could not be saved.</p>}
    {scopes.map((scope, index) => <details key={scope.slug} className="my-3">
      <summary>{scope.name}</summary>
      {lists[index].error ? <p role="alert">Unable to load workspace members.</p> : <>
        {lists[index].data?.length === 0 && <p>No eligible members found.</p>}
        {lists[index].data?.map((person: { id: string; name: string; assigned: boolean }) =>
          <form key={person.id} action={manageAccess} className="follow-up-row flex flex-wrap gap-3 items-center">
            <input type="hidden" name="operation" value="delegated_assignment"/>
            <input type="hidden" name="scope" value={scope.slug}/>
            <input type="hidden" name="subject" value={person.id}/>
            <span>{person.name}</span>
            <button className="button" name="intent" value={person.assigned ? 'revoke' : 'grant'}>
              {person.assigned ? 'Remove access' : 'Give viewing access'}
            </button>
          </form>)}
      </>}
    </details>)}
  </section>;
}
