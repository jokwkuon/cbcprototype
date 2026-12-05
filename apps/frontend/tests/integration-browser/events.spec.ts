import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const local = process.env.CBC_DEMO_DIRECTORY || resolve(__dirname, '../../../../.local/cbc-test');
const accounts: { id: string; role: string; email: string; password: string }[] = JSON.parse(readFileSync(resolve(local, 'accounts.json'), 'utf8'));
const { env } = JSON.parse(readFileSync(resolve(local, 'status.json'), 'utf8'));
const records: { contactIds: string[] } = JSON.parse(readFileSync(resolve(local, 'records.json'), 'utf8'));

test('REQ-005/008/010 creates an event season and distinguishes registration from check-in', async ({ page }) => {
  const staff = accounts.find(account => account.role === 'staff')!;
  const api = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const { error: authError } = await api.auth.signInWithPassword({ email: staff.email, password: staff.password });
  expect(authError).toBeNull();
  const { data: person } = await api.from('contacts').select('first_name,last_name').eq('id', records.contactIds[0]).single();
  expect(person).toBeTruthy();

  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(staff.email);
  await page.getByLabel('Password', { exact: true }).fill(staff.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Events' }).click();
  await expect(page.getByRole('heading', { name: 'Events', exact: true })).toBeVisible();

  const eventName = 'Bridgelake Workshop on Community Outreach';
  const seriesName = `Bridgelake Community Conversations ${randomUUID().slice(0, 8)}`;
  await page.getByText('Manage event records', { exact: true }).click();
  await page.getByLabel('Series name', { exact: true }).fill(seriesName);
  await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Community outreach' });
  await page.getByRole('button', { name: 'Add series', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Event series added.');
  await page.getByLabel('Season name', { exact: true }).fill('Winter sessions');
  await page.getByLabel('Series', { exact: true }).selectOption({ label: seriesName });
  await page.getByRole('button', { name: 'Add season', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Event season added.');
  await page.getByLabel('Event name', { exact: true }).fill(eventName);
  await page.getByLabel('Event season', { exact: true }).selectOption({ label: `${seriesName} · Winter sessions` });
  await page.getByLabel('Start time (UTC)', { exact: true }).fill('2027-02-12T18:00');
  await page.getByLabel('Capacity', { exact: true }).fill('40');
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Event added.');

  await page.getByLabel('Season', { exact: true }).selectOption({ label: `${seriesName} · Winter sessions` });
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('link', { name: eventName, exact: true }).click();
  await page.getByText('Edit event', { exact: true }).click();
  await page.getByLabel('Venue', { exact: true }).fill('Cedar Grove Community Hall');
  await page.getByRole('button', { name: 'Save event', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Event updated.');
  await expect(page.getByText(/Cedar Grove Community Hall/)).toBeVisible();
  await page.getByLabel('Find a contact by last name').fill(person!.last_name);
  await page.getByRole('button', { name: 'Search contacts' }).click();
  await page.getByLabel('Contact', { exact: true }).selectOption(records.contactIds[0]);
  await page.getByRole('button', { name: 'Register contact' }).click();
  await expect(page.getByText(/ · Registered$/)).toBeVisible();
  const eventId = new URL(page.url()).pathname.split('/').at(-1)!;
  const { data: initial } = await api.from('event_registrations').select('checked_in_at').eq('event_id', eventId).single();
  expect(initial?.checked_in_at).toBeNull();
  const duplicate = await api.from('event_registrations').insert({ event_id: eventId, contact_id: records.contactIds[0] });
  expect(duplicate.error?.code).toBe('23505');
  await page.getByRole('button', { name: 'Check in', exact: true }).click();
  await expect(page.getByText(/ · Checked in$/)).toBeVisible();

  const attendance = await api.from('event_attendance_summary')
    .select('reservations,checked_in,cancellations').eq('id', eventId).single();
  expect(attendance.error).toBeNull();
  expect(attendance.data).toEqual({ reservations: 1, checked_in: 1, cancellations: 0 });
  await page.goto('/analytics/events');
  await expect(page.getByRole('heading', { name: 'Event attendance' })).toBeVisible();
  await expect(page.getByRole('link', { name: eventName, exact: true }).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileEvent = page.getByRole('list', { name: 'Event attendance results' }).getByRole('listitem')
    .filter({ has: page.locator(`a[href="/events/${eventId}"]`) });
  await expect(mobileEvent.getByText('Checked in', { exact: true })).toBeVisible();
  await expect(mobileEvent.locator('dd')).toHaveText(['1', '1', '0']);
  const exportRows = await api.from('event_attendance_exports').select('id').eq('id', eventId);
  expect(exportRows.error).toBeNull();
  expect(exportRows.data).toEqual([]);
  const deniedCsv = await page.request.get('/analytics/events/export');
  expect([403, 404]).toContain(deniedCsv.status());
  expect(await deniedCsv.text()).toBe('');

  const admin = accounts.find(account => account.role === 'admin')!;
  const operator = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  expect((await operator.auth.signInWithPassword({ email: admin.email, password: admin.password })).error).toBeNull();
  const assign = { operation: 'assignment', subject: staff.id, scope: 'events', enabled: true };
  const baseline = ['view', 'create', 'edit'];
  try {
    expect((await operator.rpc('manage_workspace_access', { ...assign, permissions: [...baseline, 'export'] })).error).toBeNull();
    const authorized = await api.from('event_attendance_exports').select('id').eq('id', eventId);
    expect(authorized.error).toBeNull();
    expect(authorized.data).toEqual([{ id: eventId }]);
    const csv = await page.request.get('/analytics/events/export');
    expect(csv.status()).toBe(200);
    expect(await csv.text()).toContain(eventName);
  } finally {
    expect((await operator.rpc('manage_workspace_access', { ...assign, permissions: baseline })).error).toBeNull();
  }
  expect((await api.from('event_attendance_exports').select('id').eq('id', eventId)).data).toEqual([]);

  const viewer = accounts.find(account => account.role === 'viewer')!;
  await api.auth.signOut();
  expect((await api.auth.signInWithPassword({ email: viewer.email, password: viewer.password })).error).toBeNull();
  expect((await api.from('event_registrations').select('contact_id').eq('event_id', eventId)).data).toEqual([]);
  for (const view of ['event_attendance_summary', 'event_attendance_exports']) {
    const denied = await api.from(view).select('id').eq('id', eventId);
    expect(denied.error).toBeNull();
    expect(denied.data).toEqual([]);
  }
  expect((await api.from('event_registrations').insert({ event_id: eventId, contact_id: records.contactIds[1] })).error?.code).toBe('42501');
});
