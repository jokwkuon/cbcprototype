import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { chmodSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const local = process.env.CBC_DEMO_DIRECTORY || resolve(__dirname, '../../../../.local/cbc-test');
const read = (file: string) => JSON.parse(readFileSync(resolve(local, file), 'utf8'));
const accounts = read('accounts.json') as { id: string; name: string; email: string; password: string }[];
const fixture = read('mentorship-records.json');
const { env } = read('status.json');

function account(name: string) {
  const item = accounts.find(actor => actor.name === name);
  if (!item) throw new Error('Missing fictional workspace account');
  return item;
}

async function browserLogin(page: Page, name: string) {
  const item = account(name);
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(item.email);
  await page.getByLabel('Password', { exact: true }).fill(item.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/home$/);
}

async function apiLogin(name: string) {
  const api = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { email, password } = account(name);
  expect((await api.auth.signInWithPassword({ email, password })).error?.code).toBeUndefined();
  return api;
}

test('REQ-008/011 Settings assigns, revokes and audits access through real Auth and PostgREST', async ({ page, browser }) => {
  const staff = await apiLogin('unassigned');
  const admin = await apiLogin('admin');
  const person = account('unassigned').id;
  const params = { operation: 'assignment', subject: person, scope: 'mentorship' };
  const getPair = () => staff.from('mentorship_details').select('id').eq('id', fixture.pairId);
  const prior = await admin.from('workspace_assignments').select('workspace_slug').eq('user_id', person);
  expect(prior.error?.code).toBeUndefined();
  expect(prior.data).toEqual([]);
  const actorPage = await browser.newPage();
  try {
    expect((await getPair()).data).toEqual([]);
    expect((await staff.from('mentorship_checkins').select('id').eq('id', fixture.checkinId)).data).toEqual([]);
    expect((await staff.rpc('manage_workspace_access', { ...params, enabled: true, permissions: ['view', 'restricted'] })).error?.code).toBe('42501');
    expect((await staff.rpc('manage_workspace_access', { operation: 'account', subject: person, enabled: true, requested_role: 'admin' })).error?.code).toBe('42501');
    await browserLogin(page, 'admin');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Account administration' })).toBeVisible();
    const user = page.locator('details').filter({ has: page.getByText('Avery Brooks · staff · Active', { exact: true }) }).last();
    await user.locator(':scope > summary').click();
    await user.getByText('Scholarship · Unassigned', { exact: true }).click();
    if (!process.env.CI) {
      const evidence = resolve(local, 'workspace-authorization-screenshots');
      mkdirSync(evidence, { recursive: true, mode: 0o700 });
      const desktop = page.viewportSize()!;
      for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]] as const) {
        await page.setViewportSize({ width, height });
        await user.getByText('Scholarship · Unassigned', { exact: true }).scrollIntoViewIfNeeded();
        const path = resolve(evidence, `settings-${name}.png`);
        await page.screenshot({ path });
        chmodSync(path, 0o600);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      await page.setViewportSize(desktop);
    }
    await user.getByRole('button', { name: 'Save workspace access' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Access updated.' })).toBeVisible();
    await browserLogin(actorPage, 'unassigned');
    await actorPage.getByLabel('Account menu').click();
    await expect(actorPage.getByRole('combobox', { name: 'Workspace' }).locator('option')).toHaveText(['All my work', 'Scholarship']);
    await actorPage.getByRole('combobox', { name: 'Workspace' }).selectOption('scholarship');
    await actorPage.getByRole('button', { name: 'Open workspace' }).click();
    await expect(actorPage.getByRole('heading', { name: 'Scholarship', exact: true })).toBeVisible();
    await actorPage.goto(`/mentorship/${fixture.pairId}`);
    await expect(actorPage.getByText('This page could not be found.', { exact: true })).toBeVisible();
    await page.goto('/settings');
    await user.locator(':scope > summary').click();
    await user.getByText('Mentorship · Unassigned', { exact: true }).click();
    await user.getByRole('checkbox', { name: 'Read restricted records' }).check();
    await user.getByRole('button', { name: 'Save workspace access' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Access updated.' })).toBeVisible();
    expect((await getPair()).data).toEqual([{ id: fixture.pairId }]);
    await actorPage.goto(`/mentorship/${fixture.pairId}`);
    await expect(actorPage.getByRole('heading', { name: 'Check-in history' })).toBeVisible();
    const deniedExport = await actorPage.request.get('/reports/mentorship/export');
    expect(deniedExport.status()).toBe(403);
    await page.goto('/settings');
    await user.locator(':scope > summary').click();
    await user.getByText('Mentorship · Assigned', { exact: true }).click();
    await user.getByRole('button', { name: 'Revoke workspace access' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Access updated.' })).toBeVisible();
    expect((await getPair()).data).toEqual([]);
    await page.getByText('Recent administrative changes', { exact: true }).click();
    await expect(page.getByText(/workspace assignments · delete/).first()).toBeVisible();
  } finally {
    await actorPage.close();
    for (const scope of ['scholarship', 'mentorship']) {
      const result = await admin.rpc('manage_workspace_access', { ...params, scope, enabled: false });
      expect(result.error?.code).toBeUndefined();
    }
  }
});
