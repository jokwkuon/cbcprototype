\set ON_ERROR_STOP on
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %',label; end if; end $$;
create function pg_temp.expect_error(statement text, expected text, label text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate = expected then return; end if;
    raise exception 'FAIL: % expected %, received %',label,expected,sqlstate;
  end;
  raise exception 'FAIL: % unexpectedly allowed',label;
end $$;
begin;
insert into auth.users(id,email,raw_user_meta_data)
 values('fa000000-0000-4000-8000-000000000006','avery.chen@example.test','{"full_name":"Avery Chen"}');
update public.profiles set role='staff' where id='fa000000-0000-4000-8000-000000000006';
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
-- Other SQL suites roll back their own fixtures. Build this slice's own linked graph.
insert into public.organizations(id,name) values('fa000000-0000-4000-8000-000000000001','Juniper Quay Cooperative');
insert into public.contacts(id,organization_id,first_name,last_name) values
 ('fa000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000001','Avery','Chen'),
 ('fa000000-0000-4000-8000-000000000003','fa000000-0000-4000-8000-000000000001','Leila','Ford');
insert into public.programs(id,name) values('fa000000-0000-4000-8000-000000000004','Juniper Quay Mentorship');
insert into public.program_cohorts(id,program_id,label)
 values('fa000000-0000-4000-8000-000000000005','fa000000-0000-4000-8000-000000000004','Winter Circle');
insert into public.mentorship_pairs(id,organization_id,mentor_id,mentee_id,program_id,cohort_id,start_date,status,workspace_slug)
values
 ('ca000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000001',
  'fa000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000003',
  'fa000000-0000-4000-8000-000000000004','fa000000-0000-4000-8000-000000000005','2020-01-01','Active','mentorship'),
 ('ca000000-0000-4000-8000-000000000003','fa000000-0000-4000-8000-000000000001',
  'fa000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000003',
  'fa000000-0000-4000-8000-000000000004','fa000000-0000-4000-8000-000000000005','2020-01-01','Active',null);
insert into public.mentorship_checkins(pair_id,checked_in_on,feedback)
 values('ca000000-0000-4000-8000-000000000002','2020-01-02','Juniper Quay check-in');
insert into public.contributions(id,organization_id,contribution_date,amount,contribution_type,finance_classified)
 values('fa000000-0000-4000-8000-000000000007','fa000000-0000-4000-8000-000000000001','2020-01-01',49.95,'Cash',false);
insert into public.cash_receipts(contribution_id,received_on,amount)
 values('fa000000-0000-4000-8000-000000000007','2020-01-02',11.19);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true((select count(*)=1 from public.finance_review_queue()
 where id='fa000000-0000-4000-8000-000000000007'),'historical commitment queued without classifying');
select pg_temp.assert_true((select count(*)=0 from public.contribution_details
 where id='fa000000-0000-4000-8000-000000000007'),'pending commitment hidden from Finance');
select pg_temp.assert_true((select count(*)=0 from public.giving_receipts
 where contribution_id='fa000000-0000-4000-8000-000000000007'),'pending receipt hidden with its commitment');
select public.approve_finance_classification('fa000000-0000-4000-8000-000000000007');
select pg_temp.assert_true((select cash_received='11.19' from public.contribution_details
 where id='fa000000-0000-4000-8000-000000000007'),'classification preserves exact cash');
select pg_temp.assert_true((select count(*)=1 from public.mentorship_review_queue()),'unassigned pair enters admin review');
select pg_temp.assert_true((select count(*)=0 from public.mentorship_pairs where workspace_slug is null),'pending data excluded even for assigned admin');
select pg_temp.expect_error($q$select public.manage_workspace_access('account',auth.uid(),requested_role=>'viewer',enabled=>false)$q$,'42501','administrator cannot deactivate self');
select public.manage_workspace_access('assignment','fa000000-0000-4000-8000-000000000006','scholarship',enabled=>true,permissions=>array['view']::public.workspace_capability[]);
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000006',true);
select pg_temp.assert_true((select count(*)=1 from public.workspaces where slug='scholarship'),'assigned actor reads scholarship workspace');
select pg_temp.assert_true((select count(*)=0 from public.mentorship_details),'cross-workspace view hides pairs');
select pg_temp.assert_true((select count(*)=0 from public.contributions),'Scholarship has no implicit Finance access');
select pg_temp.expect_error($q$select public.giving_summary(2025)$q$,'42501','financial totals reject unauthorized staff');
select pg_temp.expect_error($q$select public.approve_finance_classification('fa000000-0000-4000-8000-000000000007')$q$,
 '42501','staff cannot approve financial classification');

select pg_temp.assert_true((select count(*)=0 from public.mentorship_checkins),'cross-workspace base-table read hides check-ins');
select pg_temp.assert_true((select count(*)=0 from public.mentorship_review_queue()),'staff cannot inspect review queue');
select pg_temp.expect_error($q$select public.manage_workspace_access('assignment',auth.uid(),'mentorship',enabled=>true,permissions=>array['view','restricted']::public.workspace_capability[])$q$,'42501','staff cannot forge assignment');
select pg_temp.expect_error($q$select public.manage_workspace_access('account',auth.uid(),requested_role=>'admin',enabled=>true)$q$,'42501','staff cannot forge role changes');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.manage_workspace_access('assignment','fa000000-0000-4000-8000-000000000006','mentorship',enabled=>true,permissions=>array['view']::public.workspace_capability[]);
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000006',true);
select pg_temp.assert_true((select count(*)=0 from public.mentorship_pairs),'workspace view capability alone cannot read restricted pair');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.manage_workspace_access('mentorship_grant','fa000000-0000-4000-8000-000000000006',enabled=>true,record_id=>'ca000000-0000-4000-8000-000000000002');
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000006',true);
select pg_temp.assert_true((select count(*)=1 from public.mentorship_details where id='ca000000-0000-4000-8000-000000000002'),'record grant unlocks assigned restricted pair');
select pg_temp.expect_error($q$update public.mentorship_pairs set confidentiality='workspace'$q$,'42501','actor cannot change classification directly');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select public.manage_workspace_access('account','fa000000-0000-4000-8000-000000000006',requested_role=>'staff',enabled=>false);
select pg_temp.assert_true((select count(*)>=4 from public.workspace_permission_audit where actor_id=auth.uid()),'administrative writes are audited');
select pg_temp.expect_error($q$delete from public.workspace_permission_audit$q$,'42501','audit cannot be erased by admin');
select set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000006',true);
select pg_temp.assert_true((select count(*)=0 from public.mentorship_details),'deactivated actor immediately loses scoped records');
rollback;
