-- REQ-008/010/013. Classify cohorts through their program and retain one recipient identity.
begin;
alter table public.programs add column workspace_slug text references public.workspaces(slug);
alter table public.program_recipients add column workspace_slug text references public.workspaces(slug);
create index program_recipient_workspace_idx on public.program_recipients(workspace_slug);
create index program_workspace_idx on public.programs(workspace_slug);

create function private.program_default_scope() returns text
language sql stable security invoker set search_path='' as $$
 select case when count(*)=1 then min(slug) end from public.workspaces
 where slug in ('scholarship','fellowship','impact')
   and private.workspace_can(slug,'create') and private.workspace_can(slug,'restricted')
$$;
revoke all on function private.program_default_scope() from public,anon,authenticated;
grant execute on function private.program_default_scope() to authenticated;
alter table public.programs alter column workspace_slug set default private.program_default_scope();
alter table public.program_recipients alter column workspace_slug set default private.program_default_scope();

-- Classification is immutable through regular API updates.
revoke update on public.programs,public.program_recipients from authenticated;
grant update(id,name,description,funding_program_id,created_at,updated_at) on public.programs to authenticated;
grant update(id,name,contact_id,organization_id,alumni_since,notes,created_at,updated_at) on public.program_recipients to authenticated;
create policy "program workspace creation" on public.programs as restrictive for insert to authenticated
 with check(private.workspace_can(workspace_slug,'create') and private.workspace_can(workspace_slug,'restricted'));
create policy "program workspace editing" on public.programs as restrictive for update to authenticated
 using(private.workspace_can(workspace_slug,'edit') and private.workspace_can(workspace_slug,'restricted'))
 with check(private.workspace_can(workspace_slug,'edit') and private.workspace_can(workspace_slug,'restricted'));

create table public.program_recipient_grants (
 recipient_id uuid not null references public.program_recipients(id),
 user_id uuid not null references public.profiles(id),
 workspace_slug text not null references public.workspaces(slug),
 primary key(recipient_id,user_id,workspace_slug)
);
alter table public.program_recipient_grants enable row level security;
revoke all on public.program_recipient_grants from public,anon,authenticated;
create trigger workspace_permission_audit after insert or update or delete on public.program_recipient_grants
 for each row execute function private.audit_workspace_permissions();

create function private.program_recipient_visible(record_id uuid, scope text) returns boolean
language sql stable security definer set search_path='' as $$
 select scope is not null and (
  (private.workspace_can(scope,'view') and private.workspace_can(scope,'restricted'))
  or exists(select 1 from public.program_recipient_grants g where g.recipient_id=record_id
    and g.user_id=(select auth.uid()) and private.workspace_can(g.workspace_slug,'view'))
 )
$$;
revoke all on function private.program_recipient_visible(uuid,text) from public,anon,authenticated;
grant execute on function private.program_recipient_visible(uuid,text) to authenticated;
create policy "recipient workspace read" on public.program_recipients as restrictive for select to authenticated
 using (private.program_recipient_visible(id,workspace_slug));
create policy "recipient workspace creation" on public.program_recipients as restrictive for insert to authenticated
 with check(private.workspace_can(workspace_slug,'create') and private.workspace_can(workspace_slug,'restricted'));
create policy "recipient workspace editing" on public.program_recipients as restrictive for update to authenticated
 using(private.workspace_can(workspace_slug,'edit') and private.workspace_can(workspace_slug,'restricted'))
 with check(private.workspace_can(workspace_slug,'edit') and private.workspace_can(workspace_slug,'restricted'));

create function private.program_record_access(program uuid, capability public.workspace_capability) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.programs p where p.id=program
   and private.workspace_can(p.workspace_slug,capability) and private.workspace_can(p.workspace_slug,'restricted'))
$$;
revoke all on function private.program_record_access(uuid,public.workspace_capability) from public,anon,authenticated;
grant execute on function private.program_record_access(uuid,public.workspace_capability) to authenticated;
create policy "cohort workspace creation" on public.program_cohorts as restrictive for insert to authenticated
 with check(private.program_record_access(program_id,'create'));
create policy "cohort workspace editing" on public.program_cohorts as restrictive for update to authenticated
 using(private.program_record_access(program_id,'edit')) with check(private.program_record_access(program_id,'edit'));

create policy "enrollment workspace read" on public.program_enrollments as restrictive for select to authenticated
 using(private.program_record_access(program_id,'view')
   and exists(select 1 from public.program_recipients r where r.id=recipient_id));
create policy "enrollment workspace creation" on public.program_enrollments as restrictive for insert to authenticated
 with check(private.program_record_access(program_id,'create')
   and exists(select 1 from public.program_recipients r where r.id=recipient_id));
create policy "enrollment workspace editing" on public.program_enrollments as restrictive for update to authenticated
 using(private.program_record_access(program_id,'edit') and exists(select 1 from public.program_recipients r where r.id=recipient_id))
 with check(private.program_record_access(program_id,'edit') and exists(select 1 from public.program_recipients r where r.id=recipient_id));

create view public.program_enrollment_exports with(security_invoker=true) as
 select d.* from public.program_enrollment_details d where private.program_record_access(d.program_id,'export');
revoke all on public.program_enrollment_exports from public,anon,authenticated;
grant select on public.program_enrollment_exports to authenticated;

create function private.program_classification_queue()
returns table(kind text,id uuid,label text) language sql stable security definer set search_path='' as $$
 select * from (
  select 'program'::text,p.id,p.name from public.programs p where p.workspace_slug is null
  union all
  select 'recipient',r.id,coalesce(nullif(concat_ws(' ',c.first_name,c.last_name),''),r.name)
  from public.program_recipients r left join public.contacts c on c.id=r.contact_id where r.workspace_slug is null
 ) pending(kind,id,label) where (select private.is_workspace_admin())
 order by kind,label,id limit 100
$$;
create function public.program_classification_queue()
returns table(kind text,id uuid,label text) language sql stable security invoker set search_path='' as $$
 select * from private.program_classification_queue()
$$;
create function private.classify_program_record(kind text, record_id uuid, scope text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if not private.is_workspace_admin() then raise exception 'Administration required' using errcode='42501'; end if;
 if not exists(select 1 from public.workspaces where slug=scope and not archived) then
   raise exception 'Select an active workspace' using errcode='22023';
 end if;
 case kind
 when 'program' then update public.programs set workspace_slug=scope where id=record_id and workspace_slug is null;
 when 'recipient' then update public.program_recipients set workspace_slug=scope where id=record_id and workspace_slug is null;
 else raise exception 'Unknown record type' using errcode='22023';
 end case;
 if not found then raise exception 'Pending record unavailable' using errcode='22023'; end if;
 insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
 values(auth.uid(),kind,'classify',jsonb_build_object('id',record_id),jsonb_build_object('id',record_id,'workspace',scope));
end
$$;
create function public.classify_program_record(kind text, record_id uuid, scope text) returns void
language sql security invoker set search_path='' as $$ select private.classify_program_record(kind,record_id,scope) $$;
revoke all on function private.program_classification_queue(),public.program_classification_queue(),
 private.classify_program_record(text,uuid,text),public.classify_program_record(text,uuid,text) from public,anon,authenticated;
grant execute on function private.program_classification_queue(),public.program_classification_queue(),
 private.classify_program_record(text,uuid,text),public.classify_program_record(text,uuid,text) to authenticated;
commit;
