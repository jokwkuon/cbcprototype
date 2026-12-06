-- Synthetic identities only. No passwords or tokens. Used in disposable test database.
insert into auth.users(id,email,raw_user_meta_data) values
('10000000-0000-4000-8000-000000000001','admin@example.test','{"full_name":"Morgan Hayes"}'),
('10000000-0000-4000-8000-000000000002','staff-a@example.test','{"full_name":"Jordan Ellis"}'),
('10000000-0000-4000-8000-000000000003','staff-b@example.test','{"full_name":"Simone Clarke"}'),
('10000000-0000-4000-8000-000000000004','finance@example.test','{"full_name":"Evelyn Brooks"}'),
('10000000-0000-4000-8000-000000000005','viewer@example.test','{"full_name":"Noah Bennett"}'),
('10000000-0000-4000-8000-000000000006','inactive@example.test','{"full_name":"Harper Reed"}');
update public.profiles set role = case right(id::text,1) when '1' then 'admin'::public.app_role when '4' then 'finance'::public.app_role when '5' then 'viewer'::public.app_role else 'staff'::public.app_role end;
update public.profiles set is_active=false where id='10000000-0000-4000-8000-000000000006';
-- Existing synthetic workflows exercise explicitly approved scopes, including read-only roles.
insert into public.workspace_administrators(user_id)
values ('10000000-0000-4000-8000-000000000001');
insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
select 'mentorship',id,case when role in ('admin','staff')
  then array['view','create','edit','export','restricted']::public.workspace_capability[]
  else array['view','export','restricted']::public.workspace_capability[] end
from public.profiles where is_active;
insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
select 'finance',id,case when role in ('admin','finance')
  then array['view','create','edit','export','restricted']::public.workspace_capability[]
  else array['view','export','restricted']::public.workspace_capability[] end
from public.profiles where is_active;

insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
select 'scholarship',id,case when role in ('admin','staff')
 then array['view','create','edit','export','restricted']::public.workspace_capability[]
 else array['view','export','restricted']::public.workspace_capability[] end
from public.profiles where is_active;

insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
select 'leadership',id,array['view','create','edit','restricted']::public.workspace_capability[]
from public.profiles where is_active and role='admin';

insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
select workspace.slug,p.id,case when p.role in ('admin','staff')
 then array['view','create','edit']::public.workspace_capability[]
 else array['view']::public.workspace_capability[] end
from public.profiles p cross join (values ('operations'),('events'),('membership')) workspace(slug) where p.is_active;
