import { randomUUID } from 'node:crypto';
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
  // A timed-out earlier run may leave assignments on this dedicated test persona.
  for (const scope of ['scholarship', 'mentorship']) {
    const reset = await admin.rpc('manage_workspace_access', { ...params, scope, enabled: false });
    expect(reset.error?.code).toBeUndefined();
  }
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

test('REQ-004/008 finance scope gates base relations, summaries, snapshot RPCs, dashboard and exports', async ({ page }) => {
  const finance = await apiLogin('finance');
  const staff = await apiLogin('unassigned');
  const scholarship = await apiLogin('scholarship');
  const leadership = await apiLogin('leadership');
  const giving = read('giving-records.json');
  const contribution = giving.contributionIds[0];
  const financeRecord = await finance.from('contribution_details').select('id,amount').eq('id', contribution).single();
  expect(financeRecord.error?.code).toBeUndefined();
  expect(financeRecord.data).toEqual({ id: contribution, amount: '2000' });
  const summary = await finance.rpc('giving_summary', { p_year: giving.year });
  expect(summary.error?.code).toBeUndefined();
  expect(Number(summary.data.annual_cash)).toBeGreaterThanOrEqual(750);
  for (const denied of [staff, scholarship, leadership]) {
    for (const table of ['contributions', 'cash_receipts', 'giving_document_links', 'contribution_details', 'giving_receipts']) {
      const result = await denied.from(table).select('id', { count: 'exact' });
      expect(result.error?.code).toBeUndefined();
      expect(result.count).toBe(0);
    }
    expect((await denied.rpc('giving_summary', { p_year: giving.year })).error?.code).toBe('42501');
    expect((await denied.rpc('save_cash_received_snapshot', {
      period_start: `${giving.year}-01-01`, period_end: `${giving.year}-12-31`,
    })).error?.code).toBe('42501');
  }
  expect((await staff.rpc('approve_finance_classification', { record_id: contribution })).error?.code).toBe('42501');
  await browserLogin(page, 'unassigned');
  await page.goto('/giving');
  await expect(page.getByText('This section requires approved Funding and Finance access.')).toBeVisible();
  const response = await page.request.get('/reports/financial/export');
  expect(response.status()).toBe(403);
  expect(response.headers()['content-type'] ?? '').not.toContain('text/csv');
  await page.goto('/dashboard');
  const tiles = page.getByRole('region', { name: 'Executive KPIs' });
  await expect(tiles.getByText('Sponsorship revenue', { exact: true })).toBeVisible();
  await expect(tiles.getByText('Unavailable', { exact: true }).first()).toBeVisible();
  await expect(tiles.getByText(/^CAD /)).toHaveCount(0);
});

test('REQ-008 Settings creates a pending synthetic Auth invitation without delivering mail', async ({ page }) => {
  await browserLogin(page, 'admin');
  await page.goto('/settings');
  await page.getByText('Create synthetic invitation', { exact: true }).click();
  const email = `avery.chen-${randomUUID()}@example.test`;
  await page.getByLabel('Full name', { exact: true }).fill('Avery Chen');
  await page.getByLabel('Synthetic email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Create invitation', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Synthetic invitation created.' })).toBeVisible();
  const operator = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await operator.auth.admin.listUsers({ perPage: 100 });
  expect(error?.code).toBeUndefined();
  const user = data.users.find(item => item.email === email);
  expect(user?.user_metadata.full_name).toBe('Avery Chen');
  expect(user?.email_confirmed_at).toBeFalsy();
  await expect(page.getByText('Avery Chen · viewer · Invited', { exact: true }).first()).toBeVisible();
});

test('REQ-008 Settings deactivation and reactivation take effect on the same session', async ({ page }) => {
  const admin = await apiLogin('admin');
  const staff = await apiLogin('scholarship');
  const subject = account('scholarship').id;
  const protectedRows = () => staff.from('workspaces').select('slug');
  expect((await protectedRows()).data).toEqual([{ slug: 'scholarship' }]);
  try {
    await browserLogin(page, 'admin');
    for (const [previous, next] of [['Active', 'inactive'], ['Inactive', 'active']]) {
      await page.goto('/settings');
      await page.getByText(`Elise Martin · staff · ${previous}`, { exact: true }).click({ timeout: 8000 });
      await page.getByRole('combobox', { name: 'Account status', exact: true }).selectOption(next, { timeout: 8000 });
      await page.getByRole('button', { name: 'Save account', exact: true }).click({ timeout: 8000 });
      await expect(page.getByRole('status').filter({ hasText: 'Access updated.' })).toBeVisible();
      expect((await protectedRows()).data).toEqual(next === 'inactive' ? [] : [{ slug: 'scholarship' }]);
      if (next === 'inactive') expect((await staff.from('organizations').select('id')).data).toEqual([]);
    }
  } finally {
    expect((await admin.rpc('manage_workspace_access', {
      operation: 'account', subject, requested_role: 'staff', enabled: true,
    })).error?.code).toBeUndefined();
  }
});

test('REQ-008/010 program records and export data are checked at the PostgREST boundary', async () => {
  const seed = read('program-records.json');
  const scholarship = await apiLogin('scholarship');
  const unassigned = await apiLogin('unassigned');
  const recipient = seed.recipientIds[0];
  const enrollment = seed.enrollmentIds[0];
  const allowed = await scholarship.from('program_enrollment_details').select('id').eq('id', enrollment).single();
  expect(allowed.error?.code).toBeUndefined();
  expect(allowed.data?.id).toBe(enrollment);
  expect((await scholarship.from('program_recipients').select('id').eq('id', recipient)).data).toEqual([{ id: recipient }]);
  expect((await scholarship.from('program_enrollment_exports').select('id')).data).toEqual([]);
  expect((await unassigned.from('programs').select('id')).data).toEqual([]);
  expect((await unassigned.from('program_cohorts').select('id')).data).toEqual([]);
  expect((await unassigned.from('program_recipients').select('id')).data).toEqual([]);
  expect((await unassigned.from('program_enrollments').select('id')).data).toEqual([]);
  const aggregate = await unassigned.rpc('program_summary', { p_program_id: seed.programIds[0] });
  expect(aggregate.error?.code).toBeUndefined();
  expect(aggregate.data).toMatchObject({ participants: 0, enrollments: 0, known_support: null });
});

test('REQ-008/012 confidential document grants and delegated membership are immediately enforced', async () => {
  const admin = await apiLogin('admin');
  const manager = await apiLogin('scholarship');
  const unassigned = await apiLogin('unassigned');
  const leadership = await apiLogin('leadership');
  const record = read('document-records.json').ids[1];
  const leadershipId = account('leadership').id;
  const unassignedId = account('unassigned').id;
  const managerId = account('scholarship').id;
  const grant = { operation: 'document_grant', record_id: record, subject: leadershipId };
  const assign = { operation: 'assignment', scope: 'scholarship', subject: managerId, enabled: true };
  const delegate = { scope: 'scholarship', subject: unassignedId };
  const document = () => leadership.from('documents').select('id').eq('id', record);
  expect((await document()).data).toEqual([]);
  expect((await unassigned.from('tasks').select('id')).data).toEqual([]);
  expect((await unassigned.from('event_instances').select('id')).data).toEqual([]);
  expect((await unassigned.rpc('manage_local_workspace_member', { ...delegate, enabled: true })).error?.code).toBe('42501');
  try {
    expect((await admin.rpc('manage_document_access', { ...grant, enabled: true })).error?.code).toBeUndefined();
    expect((await document()).data).toEqual([{ id: record }]);
    expect((await admin.rpc('manage_document_access', { ...grant, enabled: false })).error?.code).toBeUndefined();
    expect((await document()).data).toEqual([]);
    expect((await admin.rpc('manage_workspace_access', { ...assign, permissions: ['view', 'restricted', 'manage_members'] })).error?.code).toBeUndefined();
    expect((await manager.rpc('manage_local_workspace_member', { ...delegate, scope: 'leadership', enabled: true })).error?.code).toBe('42501');
    expect((await manager.rpc('manage_local_workspace_member', { ...delegate, enabled: true })).error?.code).toBeUndefined();
    expect((await unassigned.from('workspaces').select('slug')).data).toEqual([{slug:'scholarship'}]);
    expect((await unassigned.from('program_recipients').select('id')).data).toEqual([]);
    expect((await manager.rpc('manage_local_workspace_member', { ...delegate, enabled: false })).error?.code).toBeUndefined();
    expect((await unassigned.from('workspaces').select('slug')).data).toEqual([]);
  } finally {
    await admin.rpc('manage_document_access', { ...grant, enabled: false });
    await admin.rpc('manage_workspace_access', { ...assign, subject: unassignedId, enabled: false });
    await admin.rpc('manage_workspace_access', { ...assign, permissions: ['view', 'restricted'] });
  }
});
