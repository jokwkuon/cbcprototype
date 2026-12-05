-- REQ-008/012. Restrict expressly confidential documents and audit classifications and grants.
begin;

alter table public.documents add column confidential_workspace text references public.workspaces(slug);
alter table public.documents alter column confidential_workspace set default 'leadership';
create index documents_confidential_workspace_idx on public.documents(confidential_workspace)
 where access_level='Admin only';

create table public.document_access_grants (
 document_id uuid not null references public.documents(id),
 user_id uuid not null references public.profiles(id),
 workspace_slug text not null references public.workspaces(slug),
 primary key(document_id,user_id),
 foreign key(workspace_slug,user_id) references public.workspace_assignments(workspace_slug,user_id) on delete cascade
);
alter table public.document_access_grants enable row level security;
revoke all on public.document_access_grants from public,anon,authenticated;
create trigger workspace_permission_audit after insert or update or delete on public.document_access_grants
 for each row execute function private.audit_workspace_permissions();

create function private.document_workspace_access(record_id uuid, scope text, capability public.workspace_capability) returns boolean
language sql stable security definer set search_path='' as $$
 select private.workspace_can(scope,capability) and
    (private.workspace_can(scope,'restricted') or (
      capability='view' and exists(select 1 from public.document_access_grants g
        where g.document_id=record_id and g.user_id=(select auth.uid()) and g.workspace_slug=scope)
    ))
$$;
revoke all on function private.document_workspace_access(uuid,text,public.workspace_capability) from public,anon,authenticated;
grant execute on function private.document_workspace_access(uuid,text,public.workspace_capability) to authenticated;

create policy "explicit confidential document reader" on public.documents for select to authenticated
 using(access_level='Admin only' and private.document_workspace_access(id,confidential_workspace,'view'));
create policy "confidential document lookup" on public.documents as restrictive for select to authenticated
 using(access_level='Internal' or private.document_workspace_access(id,confidential_workspace,'view'));
create policy "confidential document creation" on public.documents as restrictive for insert to authenticated
 with check(access_level='Internal' or private.document_workspace_access(id,confidential_workspace,'create'));
create policy "confidential document editing" on public.documents as restrictive for update to authenticated
 using(access_level='Internal' or private.document_workspace_access(id,confidential_workspace,'edit'))
 with check(access_level='Internal' or private.document_workspace_access(id,confidential_workspace,'edit'));

create function private.prevent_confidential_downgrade() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if old.access_level='Admin only' and new.access_level='Internal' then
  raise exception 'Restricted documents cannot be made visible through metadata editing' using errcode='42501';
 end if;
 return new;
end
$$;
revoke all on function private.prevent_confidential_downgrade() from public,anon,authenticated;
create trigger prevent_confidential_downgrade before update of access_level on public.documents
 for each row execute function private.prevent_confidential_downgrade();

revoke update on public.documents from authenticated;
grant update(id,name,document_type,organization_id,contact_id,initiative_id,agreement_id,agreement_classification,
 version,effective_date,expiry_date,access_level,uploaded_by,uploaded_at,updated_at,notes) on public.documents to authenticated;

-- Choices expose only record titles to authorized administrators. No content or storage paths.
create function private.confidential_record_choices()
returns table(kind text,id uuid,label text,scope text)
language sql stable security definer set search_path='' as $$
 select * from (
  select 'document'::text,d.id,d.name,d.confidential_workspace from public.documents d where d.access_level='Admin only'
  union all
  select 'mentorship',p.id,concat_ws(' / ',concat_ws(' ',a.first_name,a.last_name),concat_ws(' ',b.first_name,b.last_name)),p.workspace_slug
  from public.mentorship_pairs p join public.contacts a on a.id=p.mentor_id join public.contacts b on b.id=p.mentee_id
 ) choices(kind,id,label,scope) where (select private.is_workspace_admin())
 order by kind,label,id limit 1000
$$;
create function public.confidential_record_choices()
returns table(kind text,id uuid,label text,scope text)
language sql stable security invoker set search_path='' as $$ select * from private.confidential_record_choices() $$;

create function private.manage_document_access(operation text, record_id uuid, subject uuid, scope text, enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare current_scope text;
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if not private.is_workspace_admin() or subject=auth.uid() then
   raise exception 'Administrative access denied' using errcode='42501';
 end if;
 select d.confidential_workspace into strict current_scope from public.documents d
 where d.id=record_id and d.access_level='Admin only' for update;
 if operation='document_classification' then
   if current_scope is not null or not exists(select 1 from public.workspaces w where w.slug=scope and not w.archived) then
     raise exception 'Choose an active workspace for a document awaiting review' using errcode='22023';
   end if;
   update public.documents set confidential_workspace=scope where id=record_id;
   insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
   values(auth.uid(),'documents','classify',jsonb_build_object('id',record_id),
     jsonb_build_object('id',record_id,'workspace',scope));
 elsif operation='document_grant' and enabled then
   if current_scope is null or not exists(select 1 from public.workspace_assignments a
     where a.user_id=subject and a.workspace_slug=current_scope) then
     raise exception 'Assign workspace access first' using errcode='22023';
   end if;
   insert into public.document_access_grants(document_id,user_id,workspace_slug)
   values(record_id,subject,current_scope) on conflict do nothing;
 elsif operation='document_grant' and enabled=false then
   delete from public.document_access_grants g where g.document_id=record_id and g.user_id=subject;
 else raise exception 'Unknown document operation' using errcode='22023';
 end if;
end
$$;
create function public.manage_document_access(operation text, record_id uuid, subject uuid default null,
 scope text default null, enabled boolean default null)
returns void language sql security invoker set search_path='' as $$
 select private.manage_document_access(operation,record_id,subject,scope,enabled)
$$;

revoke all on function private.confidential_record_choices(),public.confidential_record_choices(),
 private.manage_document_access(text,uuid,uuid,text,boolean),public.manage_document_access(text,uuid,uuid,text,boolean)
 from public,anon,authenticated;
grant execute on function private.confidential_record_choices(),public.confidential_record_choices(),
 private.manage_document_access(text,uuid,uuid,text,boolean),public.manage_document_access(text,uuid,uuid,text,boolean)
 to authenticated;

commit;
