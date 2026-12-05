import { assignedWorkspaces } from '../lib/assigned-workspaces';
import { documentUploadsEnabled } from '../lib/deployment';
import {Suspense} from 'react';
import Link from 'next/link';
import {Shell} from './shell';
import {crmContext} from '../lib/crm-context';
import {relationshipDirectory,type RelationshipKind,type DirectoryParams} from '../lib/relationship-directory';
import {RelationshipDirectory} from './relationship-directory';
import {RelationshipRecord,RecordLoading} from './relationship-record';
import {Icon} from './icons';

export async function RelationshipPage({kind,params}:{kind:RelationshipKind;params:DirectoryParams}) {
  const {client,canWrite} = await crmContext();
  const title = kind === 'organization' ? 'Organizations' : 'Contacts';
  // Ignore array-valued/ambiguous query parameters at the server boundary.
  const view = Object.fromEntries(Object.entries(params).filter(([,value]) => typeof value === 'string')) as DirectoryParams;
  const workspaces = await assignedWorkspaces();
  const canClassify = workspaces.some(workspace => workspace.slug === 'operations');
  const hasRestricted = (slug: string) => workspaces.some(workspace => workspace.slug === slug && workspace.capabilities.includes('restricted'));
  const classifications = !canClassify ? [] : kind === 'organization'
    ? ['Sponsor', 'Member', 'Partner organization']
    : ['Sponsor', 'Member', 'Team member', 'Volunteer',
      ...(hasRestricted('scholarship') ? ['Scholarship recipient', 'Alumni'] : []),
      ...(hasRestricted('mentorship') ? ['Mentor', 'Mentee'] : []),
      ...(hasRestricted('leadership') ? ['Board member'] : [])];
  if (view.classification && !classifications.includes(view.classification)) delete view.classification;
  const {rows,total,page,options} = await relationshipDirectory(client,kind,view,canClassify);
  const selected = view.selected;
  return <Shell><div className="relationship-surface"><header className="relationship-page-heading"><div><div className="relationship-eyebrow">Relationships</div><h1>{title}</h1><p>{kind === 'organization' ? 'Work with the organizations behind your partnerships.' : 'People, conversations and the relationships that connect them.'}</p></div>{canWrite && <div className="flex flex-wrap gap-2">{documentUploadsEnabled() && <Link className="button button-secondary" href={`/documents/import?target=${kind}`}>Import from PDF</Link>}<Link className="button button-primary" href={`/${title.toLowerCase()}/new`}><Icon name="plus" size={15}/>Add {kind}</Link></div>}</header>
    <RelationshipDirectory kind={kind} rows={rows} total={total} page={page} options={options} classifications={classifications} params={view} initialSelected={selected}>{selected && <Suspense key={selected} fallback={<RecordLoading/>}><RelationshipRecord kind={kind} id={selected}/></Suspense>}</RelationshipDirectory>
  </div></Shell>;
}
