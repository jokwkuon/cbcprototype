'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { validId } from '../../lib/crm-validation';
import { crmContext } from '../../lib/crm-context';

export async function createEventRecord(form: FormData) {
  const { client, canWrite, profile } = await crmContext();
  if (!canWrite) throw new Error('Your account cannot manage events.');
  const kind = form.get('kind');
  const name = String(form.get('name') ?? '').trim();
  const parent = String(form.get('parent') ?? '');
  const startsAt = String(form.get('startsAt') ?? '');
  const venue = String(form.get('venue') ?? '').trim();
  const capacity = String(form.get('capacity') ?? '');
  const timestamp = new Date(`${startsAt}Z`);
  let result;
  switch (kind) {
    case 'category':
      if (profile.role !== 'admin') throw new Error('Only administrators can add event categories.');
      result = await client.from('event_categories').insert({ name });
      break;
    case 'series':
      result = await client.from('event_series').insert({ name, category_id: parent });
      break;
    case 'season':
      result = await client.from('event_seasons').insert({ name, series_id: parent });
      break;
    case 'event':
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startsAt) || !Number.isFinite(timestamp.valueOf()) ||
          timestamp.toISOString().slice(0, 16) !== startsAt || (capacity && !/^\d{1,9}$/.test(capacity))) {
        redirect('/events?result=invalid');
      }
      result = await client.from('event_instances').insert({
        name, season_id: parent, starts_at: timestamp.toISOString(),
        venue: venue || null, capacity: capacity ? Number(capacity) : null,
      });
      break;
    default:
      redirect('/events?result=invalid');
  }
  if (result.error) redirect('/events?result=save-failed');
  revalidatePath('/home');
  redirect(`/events?result=created-${kind}`);
}

export async function changeRegistration(event: string, form: FormData) {
  const { client, canWrite } = await crmContext();
  if (!canWrite) throw new Error('Your account cannot manage registrations.');
  const contact = String(form.get('contact') ?? '');
  const action = form.get('action');
  const path = `/events/${event}`;
  if (action === 'register') {
    const { error } = await client.from('event_registrations').insert({ event_id: event, contact_id: contact });
    redirect(`${path}?result=${error?.code === '23505' ? 'already-registered' : error ? 'save-failed' : 'saved'}`);
  }
  if (action !== 'check-in' && action !== 'cancel') redirect(`${path}?result=save-failed`);
  const changed = action === 'check-in' ? { checked_in_at: new Date().toISOString() } : { cancelled_at: new Date().toISOString() };
  const { data, error } = await client.from('event_registrations').update(changed)
    .eq('event_id', event).eq('contact_id', contact).is('checked_in_at', null).is('cancelled_at', null).select('contact_id').maybeSingle();
  redirect(`${path}?result=${error || !data ? 'save-failed' : 'saved'}`);
}

export async function updateEvent(id: string, form: FormData) {
  const { client, canWrite } = await crmContext();
  if (!canWrite || !validId(id)) redirect('/events?result=save-failed');
  const path = `/events/${id}`;
  const name = String(form.get('name') ?? '').trim();
  const venue = String(form.get('venue') ?? '').trim();
  const startsAt = String(form.get('startsAt') ?? '');
  const capacity = String(form.get('capacity') ?? '');
  const reference = form.get('fundingReference');
  const timestamp = new Date(startsAt + 'Z');
  if (!name || name.length > 160 || venue.length > 240
      || (reference && (typeof reference !== 'string' || !validId(reference)))
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startsAt) || !Number.isFinite(timestamp.valueOf())
      || timestamp.toISOString().slice(0, 16) !== startsAt || (capacity && !/^\d{1,9}$/.test(capacity))) {
    redirect(path + '?result=event-save-failed');
  }
  const result = await client.from('event_instances').update({
    name, venue: venue || null, starts_at: timestamp.toISOString(), capacity: capacity ? Number(capacity) : null,
    ...(reference !== null ? { funding_reference_id: reference || null } : {}),
  }).eq('id', id).select('id').maybeSingle();
  if (result.error || !result.data) redirect(path + '?result=event-save-failed');
  revalidatePath('/home');
  revalidatePath('/events');
  redirect(path + '?result=event-saved');
}
