-- REQ-008/010. Division of account, specialist and local workspace administration.
begin;

alter table public.program_recipient_grants
 add foreign key(workspace_slug,user_id) references public.workspace_assignments(workspace_slug,user_id) on delete cascade;

create function private.workspace_member_candidates(scope text)
returns table(id uuid,name text,assigned boolean)
language sql stable security definer set search_path='' as $$
 select p.id,p.full_name,a.user_id is not null
 from public.profiles p left join public.workspace_assignments a on a.user_id=p.id and a.workspace_slug=scope
 where private.workspace_can(scope,'manage_members') and p.is_active and p.role in ('staff','viewer')
 and p.id<>(select auth.uid())
 and (a.capabilities is null or not (a.capabilities && array['restricted','manage_members']::public.workspace_capability[]))
 order by p.full_name,p.id limit 500
$$;
create function public.workspace_member_candidates(scope text)
returns table(id uuid,name text,assigned boolean)
language sql stable security invoker set search_path='' as $$ select * from private.workspace_member_candidates(scope) $$;

create function private.manage_local_workspace_member(scope text, subject uuid, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare current_permissions public.workspace_capability[];
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if enabled is null or not private.workspace_can(scope,'manage_members') or subject=auth.uid()
    or not exists(select 1 from public.profiles p where p.id=subject and p.is_active and p.role in ('staff','viewer')) then
   raise exception 'Workspace management access denied' using errcode='42501';
 end if;
 select a.capabilities into current_permissions from public.workspace_assignments a where a.workspace_slug=scope and a.user_id=subject;
 if current_permissions && array['restricted','manage_members']::public.workspace_capability[] then
   raise exception 'Specialist and administrator assignments require central review' using errcode='42501';
 end if;
 if enabled then
   insert into public.workspace_assignments(workspace_slug,user_id,capabilities)
   values(scope,subject,array['view']::public.workspace_capability[]) on conflict do nothing;
 else
   delete from public.workspace_assignments a where a.workspace_slug=scope and a.user_id=subject;
   delete from public.mentorship_access_grants g using public.mentorship_pairs p
    where g.pair_id=p.id and p.workspace_slug=scope and g.user_id=subject;
 end if;
end
$$;
create function public.manage_local_workspace_member(scope text, subject uuid, enabled boolean)
returns void language sql security invoker set search_path='' as $$
 select private.manage_local_workspace_member(scope,subject,enabled)
$$;

create function private.program_recipient_grant_options()
returns table(id uuid,label text)
language sql stable security definer set search_path='' as $$
 select r.id,coalesce(nullif(concat_ws(' ',c.first_name,c.last_name),''),r.name)
 from public.program_recipients r left join public.contacts c on c.id=r.contact_id
 where r.workspace_slug is not null and (select private.is_workspace_admin())
 order by 2,r.id limit 1000
$$;
create function public.program_recipient_grant_options()
returns table(id uuid,label text)
language sql stable security invoker set search_path='' as $$ select * from private.program_recipient_grant_options() $$;

create function private.manage_recipient_grant(record_id uuid, subject uuid, scope text, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if enabled is null or not private.is_workspace_admin() or subject=auth.uid() then
   raise exception 'Administrative access denied' using errcode='42501';
 end if;
 if enabled then
   if not exists(select 1 from public.program_recipients r where r.id=record_id and r.workspace_slug is not null)
      or not exists(select 1 from public.workspace_assignments a join public.workspaces w on w.slug=a.workspace_slug
        where a.workspace_slug=scope and a.user_id=subject and not w.archived) then
     raise exception 'Classify the record and assign the user before granting access' using errcode='22023';
   end if;
   insert into public.program_recipient_grants(recipient_id,user_id,workspace_slug)
   values(record_id,subject,scope) on conflict do nothing;
 else
   delete from public.program_recipient_grants g where g.recipient_id=record_id and g.user_id=subject and g.workspace_slug=scope;
 end if;
end
$$;
create function public.manage_recipient_grant(record_id uuid, subject uuid, scope text, enabled boolean)
returns void language sql security invoker set search_path='' as $$ select private.manage_recipient_grant(record_id,subject,scope,enabled) $$;

revoke all on function private.workspace_member_candidates(text),public.workspace_member_candidates(text),
 private.manage_local_workspace_member(text,uuid,boolean),public.manage_local_workspace_member(text,uuid,boolean),
 private.program_recipient_grant_options(),public.program_recipient_grant_options(),
 private.manage_recipient_grant(uuid,uuid,text,boolean),public.manage_recipient_grant(uuid,uuid,text,boolean)
 from public,anon,authenticated;
grant execute on function private.workspace_member_candidates(text),public.workspace_member_candidates(text),
 private.manage_local_workspace_member(text,uuid,boolean),public.manage_local_workspace_member(text,uuid,boolean),
 private.program_recipient_grant_options(),public.program_recipient_grant_options(),
 private.manage_recipient_grant(uuid,uuid,text,boolean),public.manage_recipient_grant(uuid,uuid,text,boolean)
 to authenticated;
commit;
