import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { local,readStatus } from "./prepare.mjs";
import { client,check,privateWrite,accounts,sql,login,uuid } from "./client.mjs";
const status=readStatus(),operator=client(status.env.SERVICE_ROLE_KEY);
const saved=existsSync(resolve(local,"accounts.json"))?accounts():[];
const list=await operator.auth.admin.listUsers({page:1,perPage:100});check(!list.error,"Unable to list local demo Auth users.");
const result=[];
const displayNames={admin:"Morgan Hayes","staff-a":"Jordan Ellis","staff-b":"Simone Clarke",finance:"Evelyn Brooks",viewer:"Noah Bennett",unassigned:"Avery Brooks",leadership:"Renée Foster",scholarship:"Elise Martin"};
for(const [name,role] of [["admin","admin"],["staff-a","staff"],["staff-b","staff"],["finance","finance"],["viewer","viewer"],["unassigned","staff"],["leadership","viewer"],["scholarship","staff"]]){
 const email=`cbc-demo-${name}@example.test`;let user=list.data.users.find(user=>user.email===email),record=saved.find(a=>a.email===email);
 if(user){check(user.user_metadata?.cbc_synthetic_demo===true&&record?.id===user.id,"Existing demo identity lacks matching private credentials; refuse to overwrite it.");}
 else{const password=randomBytes(24).toString("base64url")+"aA7!";const created=await operator.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:displayNames[name],cbc_synthetic_demo:true}});check(!created.error&&created.data.user,"Local Auth user creation failed.");user=created.data.user;record={id:user.id,email,password,role,name};}
 const renamed=await operator.auth.admin.updateUserById(user.id,{user_metadata:{...user.user_metadata,full_name:displayNames[name]}});check(!renamed.error,"Demo account display name update failed.");
 result.push(record);privateWrite("accounts.json",result);
 sql(`update public.profiles set full_name='${displayNames[name].replaceAll("'","''")}',role='${role}',is_active=true where id='${uuid(user.id)}';`);
}
// Explicit permissions for the existing synthetic integration personas only.
sql(`insert into public.workspace_administrators(user_id) values ('${uuid(result[0].id)}') on conflict do nothing;`);
for (const account of result.slice(0,5)) {
 const writer=['admin','staff'].includes(account.role);
 const permissions=writer?"'view','create','edit','export','restricted'":"'view','export','restricted'";
 sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('mentorship','${uuid(account.id)}',array[${permissions}]::public.workspace_capability[])
 on conflict (workspace_slug,user_id) do nothing;`);
}
for (const account of result.slice(0,5)) {
 const writer=['admin','finance'].includes(account.role);
 const permissions=writer?"'view','create','edit','export','restricted'":"'view','export','restricted'";
 sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('finance','${uuid(account.id)}',array[${permissions}]::public.workspace_capability[])
 on conflict (workspace_slug,user_id) do nothing;`);
}
for (const account of result.slice(0,5)) {
 const permissions=['admin','staff'].includes(account.role)
   ? "'view','create','edit','export','restricted'" : "'view','export','restricted'";
 sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('scholarship','${uuid(account.id)}',array[${permissions}]::public.workspace_capability[])
 on conflict do nothing;`);
}
sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('leadership','${uuid(result[0].id)}','{view,create,edit,restricted}') on conflict do nothing;`);
for (const account of result.slice(0,5)) {
 const permissions=['admin','staff'].includes(account.role)?'{view,create,edit}':'{view}';
 sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('operations','${uuid(account.id)}','${permissions}'),('events','${uuid(account.id)}','${permissions}'),('membership','${uuid(account.id)}','${permissions}')
 on conflict do nothing;`);
}
for (const [name,scope] of [['leadership','leadership'],['scholarship','scholarship']]) {
 const account=result.find(item=>item.name===name);
 sql(`insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
 values ('${scope}','${uuid(account.id)}','${scope==='scholarship'?'{view,restricted}':'{view}'}') on conflict(workspace_slug,user_id) do update set capabilities=excluded.capabilities;`);
}
const admin=await login("admin"),staff=result.filter(a=>a.role==="staff");
const orgId="60000000-0000-4000-8000-000000000001",contactIds=["61000000-0000-4000-8000-000000000001","61000000-0000-4000-8000-000000000002"];
const org=await admin.from("organizations").upsert({id:orgId,name:"Prairie Lantern Ventures",organization_type:"Community Partner",industry:"Professional services",website:"https://example.test/",location:"Calgary",relationship_owner:staff[0].id,relationship_status:"Active",relationship_strength:"High",priority_level:"High",potential:"Medium",estimated_opportunity:1000,notes:"Synthetic demonstration only; no CBC records."});check(!org.error,"Organization seed failed.");
for(const [index,id] of contactIds.entries()){const c=await admin.from("contacts").upsert({id,organization_id:orgId,first_name:["Amara","Daniel"][index],last_name:["Okafor","Mensah"][index],title:["Community Partnerships Director","Business Development Lead"][index],email:["amara.okafor@example.test","daniel.mensah@example.test"][index],phone:"555-0100",contact_type:"Relationship Contact",influence_level:"Medium",interests:"Education and entrepreneurship",notes:"Synthetic only"});check(!c.error,"Contact seed failed.");}
check(!(await admin.from("organizations").update({primary_contact_id:contactIds[0]}).eq("id",orgId)).error,"Primary contact seed failed.");
const existing=await admin.from("activities").select("id").eq("organization_id",orgId).in("purpose",["Partnership planning check-in","Synthetic Demo Check-in"]).maybeSingle();check(!existing.error,"Seed activity lookup failed.");
const values={organization_id:orgId,occurred_at:"2020-07-15T14:30:00Z",activity_type:"Meeting",location:"Prairie Lantern meeting room",purpose:"Partnership planning check-in",key_discussion:"Discuss scholarship access and business mentorship",sponsor_needs:"Volunteer mentors and scholarship partners",cbc_opportunity:"Future Builders community partnership",outcome:"Prepare a partnership proposal"};
const activity=await admin.rpc("save_activity",{p_id:existing.data?.id??null,p_values:values,p_contacts:contactIds});check(!activity.error&&activity.data,"Activity seed failed.");
const calendar=await admin.rpc("activity_today");check(!calendar.error,"Demo date lookup failed.");
const day=offset=>{const d=new Date(calendar.data+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);};
const taskNames=["Overdue proposal","Due today","Upcoming check-in","Completed thank-you","Undated action","Outside seven-day queue"];
for(let index=0;index<taskNames.length;index++){
 const task={id:`62000000-0000-4000-8000-${String(index+1).padStart(12,"0")}`,activity_id:activity.data,description:`Prairie Lantern: ${taskNames[index]}`,owner_id:staff[index%2].id,due_date:index===4?null:day([-1,0,2,-1,0,10][index]),completed_at:index===3?new Date().toISOString():null};
 sql(`update public.tasks set workspace_slug='operations' where id='${task.id}' and workspace_slug is null;`);
 check(!(await admin.from("tasks").upsert(task)).error,"Follow-up seed failed.");
}
privateWrite("records.json",{organizationId:orgId,contactIds,activityId:activity.data,taskCount:6,calendarDate:calendar.data});
console.log("Seeded eight real local Auth accounts, one organization, two contacts, one activity and six follow-ups. Passwords are private; no hosted data touched.");
await (await import('./seed-giving.mjs')).seedGiving();
console.log('Seeded five contributions, four receipt records, two typed initiative references and one synthetic document link.');
await (await import('./seed-interests.mjs')).seedInterests();
console.log('Seeded one Sponsor Interest, a distinct opportunity reference, two linked discussions, one program alignment and three existing follow-up links.');
await (await import('./seed-programs.mjs')).seedPrograms();
console.log('Seeded two operational programs, three cohorts, two recipients and four enrollments with repeated identity, unknown support and unknown outcomes.');

await (await import('./seed-membership.mjs')).seedMembership();
console.log('Seeded three synthetic membership terms.');
await (await import('./seed-mentorship.mjs')).seedMentorship();
console.log('Seeded a synthetic mentorship pair and check-in.');
await (await import('./seed-documents.mjs')).seedDocuments();
console.log('Seeded two synthetic document metadata records; no binary files.');
