import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const directory = process.env.CBC_DEMO_DIRECTORY ?? resolve(__dirname,'../../../../.local/cbc-test');
const load = (file:string) => JSON.parse(readFileSync(resolve(directory,file),'utf8'));
const {env} = load('status.json');
const accounts = load('accounts.json') as {id:string;name:string;email:string;password:string}[];

test('REQ-008/009 membership access requires a workspace assignment as well as the approved account role',async ({page})=>{
  const account = accounts.find(entry=>entry.name==='unassigned')!;
  const client = createClient(env.API_URL,env.ANON_KEY,{auth:{persistSession:false}});
  expect((await client.auth.signInWithPassword(account)).error).toBeNull();
  expect((await client.from('workspace_assignments').select('workspace_slug').eq('workspace_slug','membership'))).toMatchObject({data:[],error:null});
  const read = await client.from('memberships').select('id').limit(1);
  expect(read).toMatchObject({data:[],error:null});
  const write = await client.from('memberships').insert({contact_id:'61000000-0000-4000-8000-000000000001',membership_type:'Professional Member',start_date:'2026-01-01'});
  expect(write.error?.code).toBe('42501');
  await page.goto('/login');
  await page.getByLabel('Email',{exact:true}).fill(account.email);
  await page.getByLabel('Password',{exact:true}).fill(account.password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.goto('/membership');
  await expect(page.getByText('Membership workspace access is not assigned. Contact an administrator.',{exact:true})).toBeVisible();
});
