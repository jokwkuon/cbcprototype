import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MembershipForm } from '../../../../components/membership-form';
import { Shell } from '../../../../components/shell';
import { PageHeader } from '../../../../components/ui';
import { crmContext } from '../../../../lib/crm-context';
import { membershipAccess, membershipOptions } from '../../../../lib/membership-data';
import { validId } from '../../../../lib/crm-validation';

export default async function RenewMembership({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validId(id)) notFound();
  const { client, canWrite } = await crmContext();
  const access=await membershipAccess(client);
  if (!access.canView) return <Shell><PageHeader title="Renew membership" /><p role="status">Membership workspace access is not assigned. Contact an administrator.</p></Shell>;
  if (!canWrite||!access.canCreate) return <Shell><PageHeader title="Renew membership" /><p>Read-only access.</p></Shell>;

  const [{ data, error }, { data: successor, error: successorError }, options] = await Promise.all([
    client.from('membership_details').select('contact_id,member_organization_id,member_name,organization_id,membership_type,industry')
      .eq('id', id).maybeSingle(),
    client.from('memberships').select('id').eq('renewed_from_id', id).maybeSingle(),
    membershipOptions(client),
  ]);
  if (error || successorError) throw new Error('Membership is unavailable.');
  if (!data) notFound();

  return <Shell>
    <PageHeader title="Renew membership" subtitle={data.member_name} />
    {successor ? <p>This term was renewed. <Link className="underline" href={`/membership/${successor.id}`}>Open the new term</Link>.</p> :
      <MembershipForm record={data} renewingFrom={id} {...options} />}
  </Shell>;
}
