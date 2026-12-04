import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fictionalPdf } from '../fictional-pdf';

const local = process.env.CBC_DEMO_DIRECTORY || resolve(__dirname, '../../../../.local/cbc-test');
const accounts: { id: string; role: string; email: string; password: string }[] = JSON.parse(readFileSync(resolve(local, 'accounts.json'), 'utf8'));
const { env } = JSON.parse(readFileSync(resolve(local, 'status.json'), 'utf8'));

async function signIn(page: Page, role: string) {
  const account = accounts.find(row => row.role === role)!;
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  return account;
}

test('REQ-008/012 private file upload, access denial, trash and restore', async ({ page, browser }) => {
  const owner = await signIn(page, 'staff');
  await page.goto('/files');
  const bytes = fictionalPdf(['Fictional demonstration', 'Cedar Plains sponsorship briefing']);
  await page.getByLabel('Upload PDF, PNG or JPEG').setInputFiles({
    name: 'Cedar Plains Sponsorship Briefing.pdf', mimeType: 'application/pdf', buffer: bytes,
  });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('File uploaded.');
  const file = page.locator('li').filter({ hasText: 'Cedar Plains Sponsorship Briefing.pdf' }).first();
  const href = (await file.getByRole('link', { name: 'Download' }).getAttribute('href'))!;
  const privatePath = `${owner.id}/${new URL(href, page.url()).searchParams.get('id')}`;
  const download = await page.request.get(href);
  expect(await download.body()).toEqual(bytes);
  expect(download.headers()['cache-control']).toContain('no-store');

  const other = await browser.newPage();
  try {
    await signIn(other, 'finance');
    expect((await other.request.get(href)).status()).toBe(404);
    const reader = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
    expect((await reader.auth.signInWithPassword({ email: owner.email, password: owner.password })).error).toBeNull();
    expect((await reader.storage.from('cbc-workspace-files').download(privatePath)).error).toBeTruthy();
    expect((await reader.storage.from('cbc-workspace-files').createSignedUrl(privatePath, 20)).error).toBeTruthy();
  } finally { await other.close(); }

  await file.getByRole('button', { name: 'Move to Trash' }).click();
  await expect(page.getByRole('status')).toHaveText('File moved to Trash.');
  expect((await page.request.get(href)).status()).toBe(404);
  await page.getByRole('link', { name: 'Trash', exact: true }).click();
  await file.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('status')).toHaveText('File restored.');
  expect(await (await page.request.get(href)).body()).toEqual(bytes);
});

test('REQ-004/008/013 finance snapshot is immutable and source totals can change', async ({ page, browser }) => {
  const finance = await signIn(page, 'finance');
  const reader = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  expect((await reader.auth.signInWithPassword({ email: finance.email, password: finance.password })).error).toBeNull();
  await page.goto('/analytics?start=2022-01-01&end=2026-12-31');
  await page.getByRole('button', { name: 'Generate and save snapshot' }).click();
  const exportLink = page.getByRole('link', { name: 'Download snapshot CSV' });
  const exportUrl = (await exportLink.getAttribute('href'))!;
  const id = new URL(page.url()).searchParams.get('snapshot')!;
  const before = await page.request.get(exportUrl);
  expect(before.ok()).toBeTruthy();
  const original = await before.text();
  expect(original).toContain('Month,Cash received (CAD),Receipts');
  expect((await reader.from('analytics_snapshots').update({ results: [] }).eq('id', id)).error).toBeTruthy();

  const reportPdf = await page.request.get(`${exportUrl}?format=pdf`);
  expect(reportPdf.headers()['content-type']).toBe('application/pdf');
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.load(await reportPdf.body());
  expect(pdf.getTitle()).toContain('Calgary Black Chambers');
  expect(pdf.getPageCount()).toBeGreaterThan(0);

  const source = await reader.from('cash_receipts').select('id').eq('is_void', false)
    .gte('received_on', '2022-01-01').lte('received_on', '2026-12-31').limit(1).single();
  expect(source.error).toBeNull();
  try {
    const voided = await reader.from('cash_receipts').update({ is_void: true, void_reason: 'Fictional snapshot verification' }).eq('id', source.data!.id);
    expect(voided.error).toBeNull();
    expect(await (await page.request.get(exportUrl)).text()).toBe(original);
    const live = await reader.rpc('cash_received_by_month', { period_start: '2022-01-01', period_end: '2026-12-31' });
    expect(live.error).toBeNull();
    const snapshot = await reader.from('analytics_snapshots').select('results').eq('id', id).single();
    expect(live.data).not.toEqual(snapshot.data?.results);
  } finally {
    expect((await reader.from('cash_receipts').update({ is_void: false, void_reason: null }).eq('id', source.data!.id)).error).toBeNull();
  }

  const other = await browser.newPage();
  try {
    await signIn(other, 'admin');
    expect((await other.request.get(exportUrl)).status()).toBe(404);
  } finally { await other.close(); }
});
