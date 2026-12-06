import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const directory = process.env.CBC_DEMO_DIRECTORY ?? resolve(__dirname,'../../../../.local/cbc-test');
const load = (file:string) => JSON.parse(readFileSync(resolve(directory,file),'utf8'));
const {env} = load('status.json');
const accounts = load('accounts.json') as {id:string;name:string;email:string;password:string}[];

async function actor(name:string) {
  const account = accounts.find(entry=>entry.name===name)!;
  const client = createClient(env.API_URL,env.ANON_KEY,{auth:{persistSession:false}});
  expect((await client.auth.signInWithPassword(account)).error).toBeNull();
  return {account,client};
}

test('REQ-008/010 recipient grants expire and do not return after workspace reassignment',async ()=>{
  const {client:admin} = await actor('admin');
  const {account,client:reader} = await actor('unassigned');
  const {recipientIds:[record_id]} = load('program-records.json');
  const scope = 'leadership';
  const grant = {scope,subject:account.id,record_id,enabled:true};
  const assignment = {scope,subject:account.id,operation:'assignment'};
  const visible = async () => {
    const result = await reader.from('program_recipients').select('id').eq('id',record_id);
    expect(result.error).toBeNull();
    return result.data?.length;
  };
  const assign = (enabled:boolean) => admin.rpc('manage_workspace_access',{...assignment,enabled,permissions:['view']});
  try {
    expect((await assign(true)).error).toBeNull();
    expect(await visible()).toBe(0);
    expect((await reader.rpc('manage_recipient_grant',{...grant,expiry:null})).error?.code).toBe('42501');
    expect((await admin.rpc('manage_recipient_grant',{...grant,expiry:'2000-01-01T00:00:00Z'})).error?.code).toBe('22023');
    const expiry = new Date(Date.now()+4000).toISOString();
    expect((await admin.rpc('manage_recipient_grant',{...grant,expiry})).error).toBeNull();
    expect(await visible()).toBe(1);
    expect((await reader.from('program_recipient_grants').select('expires_at')).data).toEqual([]);
    await expect.poll(visible,{timeout:9000,intervals:[300,500,700]}).toBe(0);
    const review=await admin.from('program_recipient_grants').select('expires_at').eq('recipient_id',record_id).eq('user_id',account.id).single();
    expect(review.error).toBeNull();
    expect(Date.parse(review.data!.expires_at)).toBe(Date.parse(expiry));
    expect((await admin.rpc('manage_recipient_grant',{...grant,expiry:null})).error).toBeNull();
    expect(await visible()).toBe(1);
    expect((await assign(false)).error).toBeNull();
    expect((await assign(true)).error).toBeNull();
    expect(await visible()).toBe(0);
  } finally {
    await assign(false);
  }
});
