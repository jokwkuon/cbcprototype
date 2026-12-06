import Link from 'next/link';
import { AccountDirectory, PermissionPreset } from './account-directory';
import { Delegation } from './delegation';
import { RecordChoice } from './record-choice';
import { hostedAuthOperator, syntheticAuthOperator } from '../../lib/synthetic-auth-admin';
import { crmContext } from '../../lib/crm-context';
import { createSyntheticInvitation, inviteAccount, manageAccess } from './actions';

const capabilityOptions = [
  ['create', 'Create records'], ['edit', 'Edit records'], ['export', 'Export reports'],
  ['manage_members', 'Manage members'], ['restricted', 'Read restricted records'],
] as const;

export async function Administration({ notice }: { notice?: string }) {
  const { client, user } = await crmContext();
  const check = await client.rpc('is_workspace_admin');
  if (check.data !== true) return <Delegation notice={notice}/>;
  const localOperator = syntheticAuthOperator();
  const operator = localOperator ?? hostedAuthOperator();
  const [profiles, workspaces, assignments, audit, review, financeReview, programReview, operationalReview, recordChoices, recipientChoices, recipientGrants, authAccounts] = await Promise.all([
    client.from('profiles').select('id,full_name,role,is_active').order('full_name'),
    client.from('workspaces').select('slug,name,archived').order('name'),
    client.from('workspace_assignments').select('user_id,workspace_slug,capabilities'),
    client.from('workspace_permission_audit').select('id,actor_id,occurred_at,entity,action,before_values,after_values')
      .order('id', { ascending: false }).limit(15),
    client.rpc('mentorship_review_queue'),
    client.rpc('finance_review_queue'),
    client.rpc('program_classification_queue'),
    client.rpc('operational_classification_queue'),
    client.rpc('confidential_record_choices'),
    client.rpc('program_recipient_grant_options'),
    client.from('program_recipient_grants').select('recipient_id,user_id,workspace_slug,expires_at')
      .order('expires_at', {nullsFirst:false}).order('recipient_id').order('user_id').order('workspace_slug').limit(100),
    operator?.auth.admin.listUsers({ perPage: 100 }),
  ]);
  if (profiles.error || workspaces.error || assignments.error || audit.error || review.error || financeReview.error || programReview.error || operationalReview.error || recordChoices.error || recipientChoices.error) {
    return <section className="card p-6"><h2>Account administration</h2><p role="alert">Administration could not be loaded.</p></section>;
  }
  const records = recordChoices.data as { kind: string; id: string; label: string; scope: string | null }[];
  const activeWorkspaces = workspaces.data.filter(workspace => !workspace.archived);
  const pendingInvitations = new Set(authAccounts?.data?.users.filter(account =>
    account.invited_at && !account.email_confirmed_at).map(account => account.id));
  const recipientNames = new Map<string,string>(recipientChoices.data.map((item: {id:string;label:string})=>[item.id,item.label]));
  const names = new Map(profiles.data.map(profile => [profile.id, profile.full_name]));
  return <section className="card home-panel my-5 administration" id="administration">
    <h2>Account administration</h2>
    <Link className="button my-3" href="/settings/organization-fields">Organization fields</Link>
    {notice === 'failed' ? <p role="alert">The change could not be saved. Check the fields and your permissions.</p>
      : notice === 'sent' ? <p role="status">Invitation sent.</p>
      : notice === 'invited' ? <p role="status">Synthetic invitation created.</p>
      : notice === 'saved' ? <p role="status">Access updated.</p> : null}
    {operator && <details className="my-4"><summary>{localOperator ? 'Create synthetic invitation' : 'Invite someone'}</summary>
      <form action={localOperator ? createSyntheticInvitation : inviteAccount} className="grid gap-3 my-3">
        <label>Full name <input name="fullName" required maxLength={100}/></label>
        <label>{localOperator ? 'Synthetic email' : 'Work email'} <input name="email" type="email" autoComplete="email" required/></label>
        <button className="button" type="submit">{localOperator ? 'Create invitation' : 'Send invitation'}</button>
      </form>
    </details>}
    <h3>Users</h3>
    <AccountDirectory entries={profiles.data.map(profile => {
      const status = profile.is_active ? pendingInvitations.has(profile.id) ? 'Invited' : 'Active' : 'Inactive';
      const label = `${profile.full_name} · ${profile.role} · ${status}`;
      return {id:profile.id, searchText:label, controls:<details name="admin-account" className="account-entry">
      <summary data-status={status}>{label}</summary>
      {profile.id === user.id ? <p>Signed-in administrator</p> : <>
        <form action={manageAccess} className="account-basics grid gap-3 my-3">
          <input type="hidden" name="operation" value="account"/>
          <input type="hidden" name="subject" value={profile.id}/>
          <label>Account role <select name="role" defaultValue={profile.role}>
            {['admin','staff','finance','viewer'].map(role => <option key={role}>{role}</option>)}
          </select></label>
          <label>Account status <select name="status" defaultValue={profile.is_active ? 'active' : 'inactive'}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
          </select></label>
          <button className="button" type="submit">Save account</button>
        </form>
        <h4>Workspace assignments</h4>
        {activeWorkspaces.map(workspace => {
          const assignment = assignments.data.find(item => item.user_id === profile.id && item.workspace_slug === workspace.slug);
          return <details key={workspace.slug} className="my-2">
            <summary>{workspace.name} · {assignment ? 'Assigned' : 'Unassigned'}</summary>
            <form action={manageAccess} className="grid gap-2 my-3">
              <input type="hidden" name="operation" value="assignment"/>
              <input type="hidden" name="subject" value={profile.id}/>
              <input type="hidden" name="scope" value={workspace.slug}/>
              <PermissionPreset/>
              <fieldset><legend>Permissions</legend><p>Workspace access includes viewing.</p>
                {capabilityOptions.map(([value,label]) => <label key={value} className="block">
                  <input type="checkbox" name="capability" value={value} defaultChecked={assignment?.capabilities.includes(value)}/>{' '}{label}
                </label>)}
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <button className="button" type="submit">Save workspace access</button>
                {assignment && <button className="button" name="intent" value="revoke" type="submit">Revoke workspace access</button>}
              </div>
            </form>
          </details>;
        })}
      </>}
    </details>};
    })}/>
    <details className="my-4"><summary>Manage workspaces</summary>
      {workspaces.data.map(workspace => <form key={workspace.slug} action={manageAccess} className="flex flex-wrap gap-2 my-3">
        <input type="hidden" name="operation" value="workspace"/>
        <input type="hidden" name="scope" value={workspace.slug}/>
        <label>Workspace name <input name="workspaceName" defaultValue={workspace.name} required maxLength={100}/></label>
        <label>Status <select name="status" defaultValue={workspace.archived ? 'inactive' : 'active'}>
          <option value="active">Active</option><option value="inactive">Archived</option>
        </select></label>
        <button className="button" type="submit">Update workspace</button>
      </form>)}
      <form action={manageAccess} className="flex flex-wrap gap-2 my-3">
        <input type="hidden" name="operation" value="workspace"/>
        <label>New workspace name <input name="workspaceName" required maxLength={100}/></label>
        <label>Short identifier <input name="scope" required pattern="[a-z][a-z0-9-]{0,63}" placeholder="community-outreach"/></label>
        <button className="button" type="submit">Create workspace</button>
      </form>
    </details>
    <details className="my-4"><summary>Records awaiting classification</summary>
      {review.data.length === 0 && <p>No mentorship records are waiting for classification.</p>}
      {review.data.map((record: { id: string; created_at: string }) => <form key={record.id} action={manageAccess} className="grid gap-2 my-3">
        <input type="hidden" name="operation" value="mentorship_classification"/>
        <input type="hidden" name="record" value={record.id}/>
        <p>{records.find(candidate => candidate.id === record.id)?.label ?? 'Mentorship pairing'} · Mentorship</p>
        <label>Workspace <select name="scope" required defaultValue="">
          <option value="" disabled>Choose an approved workspace</option>
          {activeWorkspaces.map(workspace => <option value={workspace.slug} key={workspace.slug}>{workspace.name}</option>)}
        </select></label>
        <label>Confidentiality <select name="classification">
          <option value="restricted">Restricted</option><option value="workspace">Workspace</option>
        </select></label>
        <button className="button" type="submit">Classify record</button>
      </form>)}
      {[...programReview.data, ...operationalReview.data].map((record: { id: string; label: string; kind: string }) => <form key={record.id} action={manageAccess} className="grid gap-2 my-3">
        <input type="hidden" name="operation" value={['event', 'follow-up'].includes(record.kind) ? 'operational_classification' : 'program_classification'}/>
        <input type="hidden" name="record" value={record.id}/>
        <input type="hidden" name="kind" value={record.kind}/>
        <p>{record.label} · {record.kind.replace(/^./, letter => letter.toUpperCase())}</p>
        <label>Workspace <select name="scope" required defaultValue="">
          <option value="" disabled>Choose a workspace</option>
          {activeWorkspaces.map(workspace => <option value={workspace.slug} key={workspace.slug}>{workspace.name}</option>)}
        </select></label>
        <button className="button" type="submit">Classify record</button>
      </form>)}
      {financeReview.data.length === 0 && <p>No funding records are waiting for classification.</p>}
      {financeReview.data.map((record: { id: string }) => <form key={record.id} action={manageAccess} className="grid gap-2 my-3">
        <input type="hidden" name="operation" value="finance_classification"/>
        <input type="hidden" name="record" value={record.id}/>
        <p>Funding commitment awaiting Finance review</p>
        <button className="button" type="submit">Classify as restricted Finance</button>
      </form>)}
      {records.filter(record => record.kind === 'document' && !record.scope).map(record =>
        <form key={record.id} action={manageAccess} className="grid gap-2 my-3">
          <input type="hidden" name="operation" value="document_classification"/>
          <input type="hidden" name="record" value={record.id}/>
          <p>{record.label} · Confidential document</p>
          <label>Workspace <select name="scope" required defaultValue="">
            <option value="" disabled>Choose a workspace</option>
            {activeWorkspaces.map(workspace => <option value={workspace.slug} key={workspace.slug}>{workspace.name}</option>)}
          </select></label>
          <button className="button" type="submit">Classify document</button>
        </form>)}
    </details>
    {(['mentorship','document','recipient'] as const).map(kind => <details className="my-4" key={kind}>
      <summary>{kind === 'mentorship' ? 'Individual mentorship access' : kind === 'document' ? 'Individual document access' : 'Individual recipient access'}</summary>
      <form action={manageAccess} className="grid gap-2 my-3">
        <input type="hidden" name="operation" value={kind + '_grant'}/>
        <label>User <select name="subject" required>
          <option value="">Select a user</option>
          {profiles.data.filter(profile => profile.is_active && profile.id !== user.id).map(profile =>
            <option key={profile.id} value={profile.id}>{profile.full_name}</option>)}
        </select></label>
        {kind === 'recipient' && <label>Workspace <select name="scope" required defaultValue="">
          <option value="" disabled>Choose the user&apos;s workspace</option>
          {activeWorkspaces.map(workspace => <option value={workspace.slug} key={workspace.slug}>{workspace.name}</option>)}
        </select></label>}
        {kind === 'recipient' && <label>Access expires (optional, UTC)<input name="recipientExpiry" type="datetime-local"/></label>}
        <RecordChoice records={kind === 'recipient' ? recipientChoices.data : records.filter(record => record.kind === kind && record.scope)}/>
        <div className="flex flex-wrap gap-2">
          <button className="button" type="submit">Grant restricted access</button>
          <button className="button" type="submit" name="intent" value="revoke">Revoke restricted access</button>
        </div>
      </form>
      {kind === 'recipient' && <section className="mt-4" aria-label="Individual recipient grants">
        <h3>Recipient grants</h3>
        {recipientGrants.error ? <p role="alert">Recipient grants could not be loaded.</p> : recipientGrants.data.length ? <ul>{recipientGrants.data.map(grant=>
          <li className="follow-up-row" key={`${grant.recipient_id}-${grant.user_id}-${grant.workspace_slug}`}>
            <strong>{names.get(grant.user_id) ?? 'Former user'} · {recipientNames.get(grant.recipient_id) ?? 'Recipient'}</strong>
            <p>{workspaces.data.find(item=>item.slug===grant.workspace_slug)?.name ?? 'Archived workspace'} · {grant.expires_at
              ? `Expires ${new Date(grant.expires_at).toLocaleString('en-CA',{timeZone:'UTC'})} UTC`
              : 'No expiration'}</p>
          </li>)}</ul> : <p>No individual recipient grants.</p>}
      </section>}
    </details>)}
    <details className="my-4"><summary>Recent administrative changes</summary>
      <ul>{audit.data.map(event => <li key={event.id} className="my-2">
        <time dateTime={event.occurred_at}>{new Date(event.occurred_at).toLocaleString('en-CA', { timeZone: 'America/Edmonton' })}</time>
        {' · '}{names.get(event.actor_id) ?? 'Local operator'}{' · '}{event.entity.replaceAll('_', ' ')}{' · '}{event.action}
        <details><summary>Change details</summary><pre className="whitespace-pre-wrap break-all">
          {JSON.stringify({ before: event.before_values, after: event.after_values }, null, 2)}
        </pre></details>
      </li>)}</ul>
    </details>
  </section>;
}
