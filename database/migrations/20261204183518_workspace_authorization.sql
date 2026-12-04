-- REQ-008/011. Synthetic workspace authorization. Bootstrap access is an operator action.
begin;

create table public.workspaces (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{0,63}$'),
  name text not null check (length(btrim(name)) between 1 and 100),
  archived boolean not null default false
);
insert into public.workspaces(slug,name) values
 ('scholarship','Scholarship'),('mentorship','Mentorship'),('fellowship','Fellowship'),
 ('impact','Impact'),('events','Events'),('membership','Membership'),
 ('finance','Funding and Finance'),('leadership','Leadership and Board'),('operations','General Operations');

create type public.workspace_capability as enum ('view','create','edit','export','manage_members','restricted');
create type public.record_confidentiality as enum ('workspace','restricted');

create table public.workspace_assignments (
  workspace_slug text not null references public.workspaces(slug),
  user_id uuid not null references public.profiles(id),
  capabilities public.workspace_capability[] not null,
  primary key (workspace_slug,user_id),
  check (array_position(capabilities, null) is null and 'view' = any(capabilities))
);
create index workspace_assignments_user_idx on public.workspace_assignments(user_id,workspace_slug);

create table public.workspace_administrators (
  user_id uuid primary key references public.profiles(id)
);
create table public.workspace_permission_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  occurred_at timestamptz not null default clock_timestamp(),
  entity text not null,
  action text not null,
  before_values jsonb,
  after_values jsonb
);

-- Existing records retain their identity and remain pending when their workspace is unknown.
alter table public.mentorship_pairs
  add column workspace_slug text references public.workspaces(slug),
  add column confidentiality public.record_confidentiality not null default 'restricted';
alter table public.mentorship_pairs alter column workspace_slug set default 'mentorship';
create index mentorship_pairs_workspace_idx on public.mentorship_pairs(workspace_slug);

create table public.mentorship_access_grants (
  pair_id uuid not null references public.mentorship_pairs(id),
  user_id uuid not null references public.profiles(id),
  primary key (pair_id,user_id)
);

alter table public.workspaces enable row level security;
alter table public.workspace_assignments enable row level security;
alter table public.workspace_administrators enable row level security;
alter table public.workspace_permission_audit enable row level security;
alter table public.mentorship_access_grants enable row level security;

revoke all on public.workspaces, public.workspace_assignments, public.workspace_administrators,
 public.workspace_permission_audit, public.mentorship_access_grants from public,anon,authenticated;
grant select on public.workspaces, public.workspace_assignments, public.workspace_permission_audit,
 public.mentorship_access_grants to authenticated;

create function private.is_workspace_admin() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.workspace_administrators a join public.profiles p on p.id=a.user_id
    where a.user_id=(select auth.uid()) and p.is_active and p.role='admin'
  )
$$;

create function private.workspace_can(scope text, capability public.workspace_capability) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.workspace_assignments a
    join public.profiles p on p.id=a.user_id
    join public.workspaces w on w.slug=a.workspace_slug
    where a.user_id=(select auth.uid()) and p.is_active and not w.archived
      and a.workspace_slug=scope and capability=any(a.capabilities)
  )
$$;

create function private.mentorship_access(scope text, confidentiality public.record_confidentiality, record_id uuid,
  capability public.workspace_capability) returns boolean
language sql stable security definer set search_path='' as $$
  select private.workspace_can(scope, capability) and (
    confidentiality='workspace' or private.workspace_can(scope,'restricted') or exists (
      select 1 from public.mentorship_access_grants where pair_id=record_id and user_id=(select auth.uid())
    )
  )
$$;

revoke all on function private.is_workspace_admin(), private.workspace_can(text,public.workspace_capability),
 private.mentorship_access(text,public.record_confidentiality,uuid,public.workspace_capability)
 from public,anon,authenticated;
grant execute on function private.is_workspace_admin(), private.workspace_can(text,public.workspace_capability),
 private.mentorship_access(text,public.record_confidentiality,uuid,public.workspace_capability) to authenticated;

create policy "read authorized workspaces" on public.workspaces for select to authenticated
 using ((select private.is_workspace_admin()) or private.workspace_can(slug,'view'));
create policy "read authorized assignments" on public.workspace_assignments for select to authenticated
 using ((select private.is_workspace_admin()) or (user_id=(select auth.uid()) and private.workspace_can(workspace_slug,'view')));
create policy "administrators read permission history" on public.workspace_permission_audit for select to authenticated
 using ((select private.is_workspace_admin()));
create policy "administrators read restricted grants" on public.mentorship_access_grants for select to authenticated
 using ((select private.is_workspace_admin()));

create function private.audit_workspace_permissions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
  values (auth.uid(),tg_table_name,lower(tg_op),
    case when tg_op<>'INSERT' then to_jsonb(old) end,
    case when tg_op<>'DELETE' then to_jsonb(new) end);
  return null;
end
$$;
revoke all on function private.audit_workspace_permissions() from public,anon,authenticated;
create trigger workspace_permission_audit after insert or update or delete on public.workspaces
 for each row execute function private.audit_workspace_permissions();
create trigger workspace_permission_audit after insert or update or delete on public.workspace_assignments
 for each row execute function private.audit_workspace_permissions();
create trigger workspace_permission_audit after insert or update or delete on public.workspace_administrators
 for each row execute function private.audit_workspace_permissions();
create trigger workspace_permission_audit after insert or update or delete on public.mentorship_access_grants
 for each row execute function private.audit_workspace_permissions();

-- Check the actor after taking the lock so a concurrent deactivation cannot leave
-- two administrators each believing that the other still has access.
create function private.manage_workspace_access(operation text, subject uuid, scope text,
  requested_role public.app_role, enabled boolean, permissions public.workspace_capability[],
  workspace_name text, classification public.record_confidentiality, record_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  old_profile jsonb;
  new_profile jsonb;
  old_classification jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(41873,1);
  if not private.is_workspace_admin() or subject=auth.uid() then
    raise exception 'Administrative access denied' using errcode='42501';
  end if;
  case operation
    when 'account' then
      if requested_role is null or enabled is null then raise exception 'Role and status required' using errcode='22023'; end if;
      select jsonb_build_object('id',id,'role',role,'is_active',is_active) into strict old_profile
        from public.profiles where id=subject for update;
      if (requested_role<>'admin' or not enabled)
        and exists(select 1 from public.workspace_administrators where user_id=subject)
        and not exists(select 1 from public.workspace_administrators a join public.profiles p on p.id=a.user_id
          where a.user_id<>subject and p.is_active and p.role='admin') then
        raise exception 'Keep an active workspace administrator' using errcode='23514';
      end if;
      update public.profiles set role=requested_role,is_active=enabled where id=subject
        returning jsonb_build_object('id',id,'role',role,'is_active',is_active) into new_profile;
      if old_profile<>new_profile then
        insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
        values(auth.uid(),'profiles','update',old_profile,new_profile);
      end if;
    when 'assignment' then
      if enabled then
        if not exists(select 1 from public.workspaces where slug=scope and not archived) then
          raise exception 'Select an active workspace' using errcode='22023';
        end if;
        insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
          values(scope,subject,permissions) on conflict(workspace_slug,user_id) do update
          set capabilities=excluded.capabilities where workspace_assignments.capabilities<>excluded.capabilities;
      else
        delete from public.workspace_assignments where workspace_slug=scope and user_id=subject;
        -- A removed assignment also releases its record-specific permissions.
        delete from public.mentorship_access_grants g using public.mentorship_pairs p
          where p.id=g.pair_id and p.workspace_slug=scope and g.user_id=subject;
      end if;
    when 'workspace' then
      insert into public.workspaces(slug,name,archived) values(scope,btrim(workspace_name),not enabled)
        on conflict(slug) do update set name=excluded.name,archived=excluded.archived;
    when 'mentorship_classification' then
      if not exists(select 1 from public.workspaces where slug=scope and not archived) or classification is null then
        raise exception 'Select a workspace and classification' using errcode='22023';
      end if;
      select jsonb_build_object('id',id,'workspace',workspace_slug,'classification',confidentiality) into strict old_classification
        from public.mentorship_pairs where id=record_id for update;
      delete from public.mentorship_access_grants where pair_id=record_id
        and old_classification->>'workspace' is distinct from scope;
      update public.mentorship_pairs set workspace_slug=scope,confidentiality=classification where id=record_id;
      insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
        values(auth.uid(),'mentorship_pairs','classify',old_classification,
          jsonb_build_object('id',record_id,'workspace',scope,'classification',classification));
    when 'mentorship_grant' then
      if enabled then
        if not exists (select 1 from public.mentorship_pairs p join public.workspace_assignments a
          on a.workspace_slug=p.workspace_slug where p.id=record_id and a.user_id=subject) then
          raise exception 'Assign workspace access first' using errcode='22023';
        end if;
        insert into public.mentorship_access_grants(pair_id,user_id) values(record_id,subject) on conflict do nothing;
      else
        delete from public.mentorship_access_grants where pair_id=record_id and user_id=subject;
      end if;
    else raise exception 'Unknown administrative operation' using errcode='22023';
  end case;
end
$$;

create function public.manage_workspace_access(operation text, subject uuid default null, scope text default null,
  requested_role public.app_role default null, enabled boolean default null,
  permissions public.workspace_capability[] default null, workspace_name text default null,
  classification public.record_confidentiality default null, record_id uuid default null)
returns void language sql security invoker set search_path='' as $$
  select private.manage_workspace_access(operation,subject,scope,requested_role,enabled,permissions,workspace_name,classification,record_id)
$$;

create function private.mentorship_review_queue()
returns table(id uuid, created_at timestamptz) language sql stable security definer set search_path='' as $$
  select p.id,p.created_at from public.mentorship_pairs p
  where (select private.is_workspace_admin()) and p.workspace_slug is null
  order by p.created_at,p.id limit 100
$$;
create function public.mentorship_review_queue()
returns table(id uuid, created_at timestamptz) language sql stable security invoker set search_path='' as $$
  select * from private.mentorship_review_queue()
$$;

create function public.is_workspace_admin() returns boolean
language sql stable security invoker set search_path='' as $$ select private.is_workspace_admin() $$;

revoke all on function private.manage_workspace_access(text,uuid,text,public.app_role,boolean,public.workspace_capability[],text,public.record_confidentiality,uuid),
 public.manage_workspace_access(text,uuid,text,public.app_role,boolean,public.workspace_capability[],text,public.record_confidentiality,uuid),
 private.mentorship_review_queue(),public.mentorship_review_queue(),public.is_workspace_admin() from public,anon,authenticated;
grant execute on function private.manage_workspace_access(text,uuid,text,public.app_role,boolean,public.workspace_capability[],text,public.record_confidentiality,uuid),
 public.manage_workspace_access(text,uuid,text,public.app_role,boolean,public.workspace_capability[],text,public.record_confidentiality,uuid),
 private.mentorship_review_queue(),public.mentorship_review_queue(),public.is_workspace_admin() to authenticated;

-- Table-level grants would let existing clients supply or change classification columns.
revoke insert,update on public.mentorship_pairs from authenticated;
grant insert (id,organization_id,mentor_id,mentee_id,program_id,cohort_id,start_date,target_end_date,status,
 checkin_frequency,issues,next_action,action_due_date) on public.mentorship_pairs to authenticated;
grant update (id,organization_id,mentor_id,mentee_id,program_id,cohort_id,start_date,target_end_date,status,
 checkin_frequency,issues,next_action,action_due_date) on public.mentorship_pairs to authenticated;

create policy "scoped mentorship read" on public.mentorship_pairs as restrictive for select to authenticated
 using (private.mentorship_access(workspace_slug,confidentiality,id,'view'));
create policy "scoped mentorship create" on public.mentorship_pairs as restrictive for insert to authenticated
 with check (private.mentorship_access(workspace_slug,confidentiality,id,'create'));
create policy "scoped mentorship edit" on public.mentorship_pairs as restrictive for update to authenticated
 using (private.mentorship_access(workspace_slug,confidentiality,id,'edit'))
 with check (private.mentorship_access(workspace_slug,confidentiality,id,'edit'));

create policy "scoped check-in read" on public.mentorship_checkins as restrictive for select to authenticated
 using (exists(select 1 from public.mentorship_pairs p where p.id=pair_id));
create policy "scoped check-in create" on public.mentorship_checkins as restrictive for insert to authenticated
 with check (exists(select 1 from public.mentorship_pairs p where p.id=pair_id and private.workspace_can(p.workspace_slug,'create')));
create policy "scoped check-in edit" on public.mentorship_checkins as restrictive for update to authenticated
 using (exists(select 1 from public.mentorship_pairs p where p.id=pair_id and private.workspace_can(p.workspace_slug,'edit')))
 with check (exists(select 1 from public.mentorship_pairs p where p.id=pair_id and private.workspace_can(p.workspace_slug,'edit')));

commit;
