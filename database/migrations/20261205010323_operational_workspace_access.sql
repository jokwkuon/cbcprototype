-- REQ-005/008/015. Scope individual events, registrations and follow-ups.
begin;
alter table public.event_instances add column workspace_slug text references public.workspaces(slug);
alter table public.event_instances alter column workspace_slug set default 'events';
alter table public.tasks add column workspace_slug text references public.workspaces(slug);
alter table public.tasks alter column workspace_slug set default 'operations';
create index events_workspace_calendar_idx on public.event_instances(workspace_slug,starts_at,id);
create index tasks_workspace_due_idx on public.tasks(workspace_slug,due_date,id);

create policy "event workspace read" on public.event_instances as restrictive for select to authenticated
 using(private.workspace_can(workspace_slug,'view'));
create policy "event workspace creation" on public.event_instances as restrictive for insert to authenticated
 with check(private.workspace_can(workspace_slug,'create'));
grant update(name,starts_at,venue,capacity,funding_reference_id) on public.event_instances to authenticated;
create policy "edit events within scope" on public.event_instances for update to authenticated
 using(public.current_role() in ('admin','staff') and private.workspace_can(workspace_slug,'edit'))
 with check(public.current_role() in ('admin','staff') and private.workspace_can(workspace_slug,'edit'));

create policy "registration workspace read" on public.event_registrations as restrictive for select to authenticated
 using(exists(select 1 from public.event_instances e where e.id=event_id));
create policy "registration workspace creation" on public.event_registrations as restrictive for insert to authenticated
 with check(exists(select 1 from public.event_instances e where e.id=event_id and private.workspace_can(e.workspace_slug,'create')));
create policy "registration workspace editing" on public.event_registrations as restrictive for update to authenticated
 using(exists(select 1 from public.event_instances e where e.id=event_id and private.workspace_can(e.workspace_slug,'edit')))
 with check(exists(select 1 from public.event_instances e where e.id=event_id and private.workspace_can(e.workspace_slug,'edit')));

revoke update on public.tasks from authenticated;
grant update(id,activity_id,description,owner_id,due_date,completed_at,created_at,updated_at) on public.tasks to authenticated;
create policy "follow-up workspace read" on public.tasks as restrictive for select to authenticated
 using(private.workspace_can(workspace_slug,'view'));
create policy "follow-up workspace creation" on public.tasks as restrictive for insert to authenticated
 with check(private.workspace_can(workspace_slug,'create'));
create policy "follow-up workspace editing" on public.tasks as restrictive for update to authenticated
 using(private.workspace_can(workspace_slug,'edit')) with check(private.workspace_can(workspace_slug,'edit'));
create policy "follow-up references follow workspace" on public.interest_tasks as restrictive for all to authenticated
 using(exists(select 1 from public.tasks t where t.id=task_id)) with check(exists(select 1 from public.tasks t where t.id=task_id));

create function private.operational_classification_queue()
returns table(kind text,id uuid,label text)
language sql stable security definer set search_path='' as $$
 select * from (
   select 'event'::text,e.id,e.name from public.event_instances e where e.workspace_slug is null
   union all select 'follow-up',t.id,t.description from public.tasks t where t.workspace_slug is null
 ) items(kind,id,label) where (select private.is_workspace_admin()) order by kind,label,id limit 100
$$;
create function public.operational_classification_queue()
returns table(kind text,id uuid,label text) language sql stable security invoker set search_path='' as $$
 select * from private.operational_classification_queue()
$$;
create function private.classify_operational_record(kind text, record_id uuid, scope text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(41873,1);
 if not private.is_workspace_admin() then raise exception 'Administrative access denied' using errcode='42501'; end if;
 if not exists(select 1 from public.workspaces where slug=scope and not archived) then
   raise exception 'Select an active workspace' using errcode='22023';
 end if;
 case kind
 when 'event' then update public.event_instances set workspace_slug=scope where id=record_id and workspace_slug is null;
 when 'follow-up' then update public.tasks set workspace_slug=scope where id=record_id and workspace_slug is null;
 else raise exception 'Unknown record type' using errcode='22023';
 end case;
 if not found then raise exception 'Pending record unavailable' using errcode='22023'; end if;
 insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
 values(auth.uid(),kind,'classify',jsonb_build_object('id',record_id),jsonb_build_object('id',record_id,'workspace',scope));
end
$$;
create function public.classify_operational_record(kind text, record_id uuid, scope text) returns void
language sql security invoker set search_path='' as $$ select private.classify_operational_record(kind,record_id,scope) $$;
revoke all on function private.operational_classification_queue(),public.operational_classification_queue(),
 private.classify_operational_record(text,uuid,text),public.classify_operational_record(text,uuid,text) from public,anon,authenticated;
grant execute on function private.operational_classification_queue(),public.operational_classification_queue(),
 private.classify_operational_record(text,uuid,text),public.classify_operational_record(text,uuid,text) to authenticated;
commit;
