import { Shell } from '../../../components/shell';
import { MembershipForm } from '../../../components/membership-form';
import { crmContext } from '../../../lib/crm-context';
import { membershipAccess, membershipOptions } from '../../../lib/membership-data';
export default async function NewMembership(){const {client,canWrite}=await crmContext(),access=await membershipAccess(client);if(!access.canView)return <Shell><h1>Create membership</h1><p role="status">Membership workspace access is not assigned. Contact an administrator.</p></Shell>;return <Shell><h1>Create membership</h1>{canWrite&&access.canCreate?<MembershipForm {...await membershipOptions(client)}/>:<p>Read-only access.</p>}</Shell>;}
