-- REQ-008/010. Bound individual recipient grants to workspace assignment and time.
begin;
alter table public.program_recipient_grants add column expires_at timestamptz
  check (expires_at is null or isfinite(expires_at));

-- Existing grants without an assignment could only regain access after reassignment.
delete from public.program_recipient_grants g where not exists (
  select 1 from public.workspace_assignments a
  where a.workspace_slug=g.workspace_slug and a.user_id=g.user_id
);
alter table public.program_recipient_grants add constraint recipient_grant_workspace_assignment
  foreign key (workspace_slug,user_id) references public.workspace_assignments(workspace_slug,user_id) on delete cascade;
create index recipient_grant_workspace_assignment_idx on public.program_recipient_grants(workspace_slug,user_id);

grant select on public.program_recipient_grants to authenticated;
create policy "administrators review recipient grants" on public.program_recipient_grants for select to authenticated
  using ((select private.is_workspace_admin()));

create or replace function private.program_recipient_visible(record_id uuid, scope text) returns boolean
language sql stable security definer set search_path='' as $$
 select scope is not null and (
  (private.workspace_can(scope,'view') and private.workspace_can(scope,'restricted'))
  or exists(select 1 from public.program_recipient_grants g where g.recipient_id=record_id
    and g.user_id=(select auth.uid()) and private.workspace_can(g.workspace_slug,'view')
    and (g.expires_at is null or g.expires_at > statement_timestamp()))
 )
$$;

create function private.manage_recipient_grant(record_id uuid, subject uuid, scope text, enabled boolean, expiry timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if enabled is null or not private.is_workspace_admin() or subject=auth.uid() then
   raise exception 'Administrative access denied' using errcode='42501';
 end if;
 if enabled then
   if expiry is not null and (not isfinite(expiry) or expiry <= clock_timestamp()) then
     raise exception 'Choose a future expiration' using errcode='22023';
   end if;
   if not exists(select 1 from public.program_recipients r where r.id=record_id and r.workspace_slug is not null)
      or not exists(select 1 from public.workspace_assignments a join public.workspaces w on w.slug=a.workspace_slug
        where a.workspace_slug=scope and a.user_id=subject and not w.archived) then
     raise exception 'Classify the record and assign the user before granting access' using errcode='22023';
   end if;
   insert into public.program_recipient_grants(recipient_id,user_id,workspace_slug,expires_at)
   values(record_id,subject,scope,expiry)
   on conflict (recipient_id,user_id,workspace_slug) do update set expires_at=excluded.expires_at
   where program_recipient_grants.expires_at is distinct from excluded.expires_at;
 else
   delete from public.program_recipient_grants g where g.recipient_id=record_id and g.user_id=subject and g.workspace_slug=scope;
 end if;
end
$$;
create or replace function private.manage_recipient_grant(record_id uuid, subject uuid, scope text, enabled boolean)
returns void language sql security definer set search_path='' as $$
 select private.manage_recipient_grant(record_id,subject,scope,enabled,null)
$$;
create function public.manage_recipient_grant(record_id uuid, subject uuid, scope text, enabled boolean, expiry timestamptz)
returns void language sql security invoker set search_path='' as $$
 select private.manage_recipient_grant(record_id,subject,scope,enabled,expiry)
$$;
revoke all on function private.manage_recipient_grant(uuid,uuid,text,boolean,timestamptz),
 public.manage_recipient_grant(uuid,uuid,text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function private.manage_recipient_grant(uuid,uuid,text,boolean,timestamptz),
 public.manage_recipient_grant(uuid,uuid,text,boolean,timestamptz) to authenticated;
commit;
