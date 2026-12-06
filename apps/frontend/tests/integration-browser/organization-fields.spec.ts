import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { chmodSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const directory = process.env.CBC_DEMO_DIRECTORY ?? resolve(__dirname,'../../../../.local/cbc-test');
const read = (file:string) => JSON.parse(readFileSync(resolve(directory,file),'utf8'));
const {env} = read('status.json');
const accounts = read('accounts.json') as {name:string;email:string;password:string}[];
const {organizationId} = read('records.json');

async function actor(name:string) {
  const account = accounts.find(entry=>entry.name===name)!;
  const client = createClient(env.API_URL,env.ANON_KEY,{auth:{persistSession:false}});
  expect((await client.auth.signInWithPassword(account)).error).toBeNull();
  return {account,client};
}

test('REQ-001/008 organization field authoring, validation, workspace access and archival',async ({page})=>{
  const {account,client:admin} = await actor('admin');
  const {client:editor} = await actor('staff-a');
  const {client:unassigned} = await actor('unassigned');
  const label='Volunteer capacity';
  let fieldId:string|undefined;
  try {
    const existing=await admin.from('organization_fields').select('id').eq('label',label).maybeSingle();
    expect(existing.error).toBeNull();
    await page.goto('/login');
    await page.getByLabel('Email',{exact:true}).fill(account.email);
    await page.getByLabel('Password',{exact:true}).fill(account.password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.goto('/settings/organization-fields');
    if (existing.data) {
      fieldId=existing.data.id;
      expect((await admin.from('organization_fields').update({archived:false}).eq('id',fieldId)).error).toBeNull();
    } else {
      await page.getByLabel('Field label',{exact:true}).fill(label);
      await page.getByLabel('Field type',{exact:true}).selectOption('number');
      await page.getByRole('button',{name:'Add field',exact:true}).click();
      await expect(page.getByRole('status')).toHaveText('Organization field saved.');
      const created=await admin.from('organization_fields').select('id').eq('label',label).single();
      expect(created.error).toBeNull();
      fieldId=created.data!.id;
    }
    const value = { organization_id:organizationId, field_id:fieldId! };
    const readValue = () => editor.from('organization_field_values').select('value').match(value);
    expect((await editor.from('organization_fields').insert({label:'Committee charter',kind:'text'})).error?.code).toBe('42501');
    expect((await unassigned.from('organization_fields').select('id').eq('id',fieldId)).data).toEqual([]);
    await page.goto(`/organizations/${organizationId}`);
    await page.getByLabel(label,{exact:true}).fill('27.5');
    await page.getByRole('button',{name:`Save ${label}`}).click();
    await expect(page.getByRole('status').filter({hasText:'Organization details updated.'})).toBeVisible();
    expect((await readValue()).data).toEqual([{value:27.5}]);
    if (!process.env.CI) {
      const output = resolve(directory, 'v2-organization-fields');
      mkdirSync(output, {recursive:true,mode:0o700});
      for (const [name,width,height] of [['desktop',1440,1000],['mobile',390,844]] as const) {
        await page.setViewportSize({width,height});
        await page.locator('#organization-fields').scrollIntoViewIfNeeded();
        const screenshot = resolve(output, `${name}.png`);
        await page.screenshot({path:screenshot});
        chmodSync(screenshot,0o600);
      }
    }
    expect((await editor.from('organization_field_values').update({value:'invalid'}).match(value)).error?.code).toBe('23514');
    expect((await unassigned.from('organization_field_values').select('value').match(value)).data).toEqual([]);
    expect((await unassigned.rpc('save_organization_field_value',{record_id:organizationId,definition_id:fieldId,field_value:'200'})).error).toBeTruthy();
    expect((await admin.from('organization_fields').update({archived:true}).eq('id',fieldId)).error).toBeNull();
    expect((await readValue()).data).toEqual([]);
    expect((await admin.from('organization_fields').update({archived:false}).eq('id',fieldId)).error).toBeNull();
    expect((await readValue()).data).toEqual([{value:27.5}]);
  } finally {
    if (fieldId) {
      await admin.from('organization_fields').update({archived:false}).eq('id',fieldId);
      await admin.from('organization_field_values').delete().match({organization_id:organizationId,field_id:fieldId});
      await admin.from('organization_fields').update({archived:true}).eq('id',fieldId);
    }
  }
});
