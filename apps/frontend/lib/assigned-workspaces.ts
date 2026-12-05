import { cache } from 'react';
import { crmContext } from './crm-context';

export const assignedWorkspaces = cache(async () => {
  const { client, user } = await crmContext();
  const { data } = await client.from('workspace_assignments')
    .select('workspace_slug,capabilities,workspaces!workspace_assignments_workspace_slug_fkey!inner(name,archived)')
    .eq('user_id', user.id).eq('workspaces.archived', false)
    .overrideTypes<{
      workspace_slug: string;
      capabilities: string[];
      workspaces: { name: string; archived: boolean };
    }[], { merge: false }>();
  return (data ?? []).map(row => ({
    slug: row.workspace_slug, name: row.workspaces.name, capabilities: row.capabilities,
  })).sort((a, b) => a.name.localeCompare(b.name));
});
