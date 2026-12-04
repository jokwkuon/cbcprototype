import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const local = process.env.CBC_DEMO_DIRECTORY || resolve(__dirname, '../../../../.local/cbc-test');
const accounts: { role: string; email: string; password: string }[] = JSON.parse(readFileSync(resolve(local, 'accounts.json'), 'utf8'));
const { env } = JSON.parse(readFileSync(resolve(local, 'status.json'), 'utf8'));
const { contactIds } = JSON.parse(readFileSync(resolve(local, 'records.json'), 'utf8'));

test('REQ-008/009 renewal retains the prior term and prevents duplicate successors', async ({ page }) => {
  const staff = accounts.find(account => account.role === 'staff')!;
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  expect((await client.auth.signInWithPassword({ email: staff.email, password: staff.password })).error).toBeNull();
  const base = await client.from('memberships').insert({
    contact_id: contactIds[0], membership_type: 'Hawthorn Circle', start_date: '2024-01-01',
    renewal_date: '2024-12-31', fee: '45.50', payment_status: 'Recorded',
  }).select('id').single();
  expect(base.error).toBeNull();

  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(staff.email);
  await page.getByLabel('Password', { exact: true }).fill(staff.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto(`/membership/${base.data!.id}`);
  await page.getByRole('link', { name: 'Renew membership', exact: true }).click();
  await expect(page.getByLabel('Membership Type', { exact: true })).toHaveValue('Hawthorn Circle');
  await expect(page.getByLabel('Membership Fee (CAD)', { exact: true })).toHaveValue('');
  await page.getByLabel('Start Date', { exact: true }).fill('2025-01-01');
  await page.getByLabel('Renewal Date', { exact: true }).fill('2025-12-31');
  await page.getByRole('button', { name: 'Save membership', exact: true }).click();
  await expect(page).toHaveURL(/\/membership\/[a-f0-9-]{36}$/);

  const [previous, successor] = await Promise.all([
    client.from('membership_details').select('start_date,fee,payment_status').eq('id', base.data!.id).single(),
    client.from('memberships').select('id,contact_id,start_date,fee').eq('renewed_from_id', base.data!.id).single(),
  ]);
  expect(previous.data).toEqual({ start_date: '2024-01-01', fee: '45.50', payment_status: 'Recorded' });
  expect(successor.data).toMatchObject({ contact_id: contactIds[0], start_date: '2025-01-01', fee: null });
  const duplicate = await client.from('memberships').insert({
    contact_id: contactIds[0], membership_type: 'Hawthorn Circle', start_date: '2026-01-01', renewed_from_id: base.data!.id,
  });
  expect(duplicate.error?.code).toBe('23505');
  const reparent = await client.from('memberships').update({ contact_id: contactIds[1] }).eq('id', successor.data!.id);
  expect(reparent.error?.code).toBe('23514');
});
