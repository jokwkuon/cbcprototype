import { randomUUID, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { fictionalPdf } from '../fictional-pdf';

const local = process.env.CBC_DEMO_DIRECTORY || resolve(__dirname, '../../../../.local/cbc-test');
const accounts: { role: string; email: string; password: string }[] = JSON.parse(readFileSync(resolve(local, 'accounts.json'), 'utf8'));
const { env } = JSON.parse(readFileSync(resolve(local, 'status.json'), 'utf8'));

async function login(page: Page, role: string) {
  const account = accounts.find(item => item.role === role)!;
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/dashboard$/);
}

async function databaseReader(role: string) {
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const account = accounts.find(item => item.role === role)!;
  const { error } = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  expect(error?.code).toBeUndefined();
  return client;
}

test('REQ-001/008/012 Staff uploads a private PDF, resumes review, and approves exactly once', async ({ page, browser }) => {
  await login(page, 'staff');
  await page.goto('/documents');
  await page.getByRole('link', { name: 'Import from PDF', exact: true }).click();
  const file = {
    name: 'Juniper Vale Organization Profile.pdf',
    mimeType: 'application/pdf',
    buffer: fictionalPdf([
      'Fictional demonstration - Organization profile',
      'Document title: Juniper Vale Organization Profile',
      'Organization name: Juniper Vale Creative Cooperative',
      'Website: junipervale.example',
      'Location: Calgary',
      `Reference: ${randomUUID()}`,
    ]),
  };
  await page.getByLabel('Choose PDF file').setInputFiles(file);
  await expect(page.getByRole('heading', { name: 'Review suggested fields' })).toBeVisible();
  await expect(page.getByLabel(/Organization name/)).toHaveValue('Juniper Vale Creative Cooperative');
  await expect(page.getByLabel('Website')).toHaveValue('junipervale.example');
  const url = new URL(page.url());
  const id = url.searchParams.get('id')!;
  expect(id).toBeTruthy();
  const service = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data: before } = await service.from('document_imports').select('document_id,sha256,storage_path').eq('id', id).single();
  expect(before?.document_id).toBeNull();
  expect(before?.sha256).toBe(createHash('sha256').update(file.buffer).digest('hex'));
  const preview = await page.request.get(`/api/document-imports?id=${id}&preview`);
  expect(preview.ok()).toBeTruthy();
  expect(preview.headers()['content-type']).toBe('application/pdf');
  expect(await preview.body()).toEqual(file.buffer);
  await expect(page.locator('iframe[title="Original PDF preview"]')).toBeVisible();

  await page.getByLabel('Industry').fill('Digital design');
  await page.getByRole('button', { name: 'Save for later' }).click();
  await expect(page.getByRole('status')).toHaveText('Review saved. You can close this page and return later.');
  await page.goto('/documents/import');
  await page.getByRole('link', { name: /Juniper Vale Organization Profile.pdf/ }).first().click();
  await expect(page.getByLabel('Industry')).toHaveValue('Digital design');
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(page.getByRole('heading', { name: 'Import approved' })).toBeVisible();
  const { data: receipt } = await service.from('document_imports').select('*').eq('id', id).single();
  expect(receipt?.status).toBe('approved');
  const reader = await databaseReader('staff');
  const { data: organization } = await reader.from('organizations').select('name,industry,website').eq('id', receipt?.record_id).single();
  expect(organization).toEqual({ name: 'Juniper Vale Creative Cooperative', industry: 'Digital design', website: 'https://junipervale.example/' });
  const { data: document } = await reader.from('documents').select('organization_id,uploaded_by').eq('id', receipt?.document_id).single();
  expect(document).toEqual({ organization_id: receipt?.record_id, uploaded_by: receipt?.uploaded_by });
  const replay = await page.request.patch('/api/document-imports', { data: { id, revision: receipt?.revision - 1, action: 'approve' } });
  expect((await replay.json()).record_id).toBe(receipt?.record_id);
  const direct = service.storage.from('cbc-import-pdfs').getPublicUrl(before?.storage_path).data.publicUrl;
  expect((await page.request.get(direct)).ok()).toBeFalsy();

  const other = await browser.newPage();
  try {
    await login(other, 'finance');
    const forbidden = await other.request.get(`/api/document-imports?id=${id}&preview`);
    expect(forbidden.status()).toBe(404);
  } finally { await other.close(); }
});

test('REQ-002/004 Finance and staff import into their existing record types', async ({ page, browser }) => {
  const service = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  for (const item of [
    { role: 'staff', entry: '/contacts', filename: 'Maribel Stone Contact Profile.pdf',
      lines: ['Contact profile', 'First name: Maribel', 'Last name: Stone', 'Email: maribel.stone@junipervale.example'],
      label: /First name/, value: 'Maribel', table: 'contacts', column: 'first_name' },
    { role: 'finance', entry: '/giving', filename: 'Firline Studio Sponsorship Agreement.pdf',
      lines: ['Sponsorship agreement', 'Commitment amount: CAD 2,500.25', 'Commitment date: 2026-10-07', 'Contribution type: Cash', 'Funding stage: Committed'],
      label: /Commitment amount/, value: '2500.25', table: 'contributions', column: 'amount' },
  ]) {
    const active = item.role === 'staff' ? page : await browser.newPage();
    try {
      await login(active, item.role);
      await active.goto(item.entry);
      await active.getByRole('link', { name: 'Import from PDF' }).click();
      await active.getByLabel('Choose PDF file').setInputFiles({ name: item.filename, mimeType: 'application/pdf',
        buffer: fictionalPdf(['Fictional demonstration', ...item.lines, `Reference: ${randomUUID()}`]) });
      await expect(active.getByLabel(item.label)).toHaveValue(item.value);
      await active.getByRole('button', { name: 'Approve import' }).click();
      await expect(active.getByRole('heading', { name: 'Import approved' })).toBeVisible();
      const id = new URL(active.url()).searchParams.get('id');
      const { data } = await service.from('document_imports').select('record_id').eq('id', id).single();
      const reader = await databaseReader(item.role);
      const { data: record } = await reader.from(item.table).select(item.column).eq('id', data?.record_id).single();
      expect(String((record as unknown as Record<string, unknown>)?.[item.column])).toBe(item.value);
    } finally { if (active !== page) await active.close(); }
  }
});
