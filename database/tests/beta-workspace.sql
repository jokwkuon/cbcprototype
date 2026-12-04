\set ON_ERROR_STOP on
-- Synthetic SQL enforcement independent of the app and the Storage service.
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
end $$;
create function pg_temp.expect_error(statement text, expected text, label text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate = expected then return; end if;
    raise exception 'FAIL: % expected %, received %', label, expected, sqlstate;
  end;
  raise exception 'FAIL: % unexpectedly allowed', label;
end $$;

insert into public.workspace_files(id, owner_id, name, content_type, file_size)
values ('fa000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','Cedar Plains Sponsor Brief.pdf','application/pdf',1000);
select pg_temp.assert_true((select not public and file_size_limit=4194304 from storage.buckets where id='cbc-workspace-files'), 'file bucket private and bounded');

set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);

select pg_temp.assert_true((select count(*)=1 from public.workspace_files), 'owner can read own file metadata');
select pg_temp.expect_error($q$update public.workspace_files set name='Forged name'$q$, '42501', 'binary metadata cannot be changed directly');
select pg_temp.expect_error($q$insert into public.workspace_files values(default,auth.uid(),'Forged file','application/pdf',500)$q$, '42501', 'direct file insert denied');
select pg_temp.expect_error($q$insert into public.event_categories(name) values('Bridgelake community meeting')$q$, '42501', 'staff cannot change category catalogue');
select pg_temp.expect_error($q$select public.save_cash_received_snapshot('2025-01-01','2025-12-31')$q$, '42501', 'staff snapshot denied');
update public.workspace_files set trashed=true;
select pg_temp.assert_true((select trashed from public.workspace_files), 'owner can trash');
update public.workspace_files set trashed=false;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
select pg_temp.assert_true((select count(*)=0 from public.workspace_files), 'finance cannot read another owner private files');
select public.save_cash_received_snapshot('2025-01-01','2025-12-31');
select pg_temp.assert_true((select count(*)=1 and bool_and(metric_version=1 and generating_role='finance') from public.analytics_snapshots), 'snapshot records metric and actor');
select pg_temp.expect_error($q$delete from public.analytics_snapshots$q$, '42501', 'snapshot deletion denied');
select pg_temp.expect_error($q$update public.analytics_snapshots set results='[]'$q$, '42501', 'snapshot edits denied');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
select pg_temp.assert_true((select count(*)=0 from public.analytics_snapshots), 'admin cannot inspect another finance owner archive');
reset role;
update public.profiles set is_active=false where id='10000000-0000-4000-8000-000000000004';
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',false);
select pg_temp.assert_true((select count(*)=0 from public.analytics_snapshots), 'deactivation revokes report visibility immediately');
select pg_temp.expect_error($q$select public.cash_received_by_month('2025-01-01','2025-12-31')$q$,'42501','deactivation revokes metric access');
reset role;
