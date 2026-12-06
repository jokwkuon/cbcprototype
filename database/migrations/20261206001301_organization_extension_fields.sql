-- REQ-001/008. Extend organization records using typed General Operations definitions.
begin;

create type public.organization_field_kind as enum ('text','long_text','number','date','boolean');

create table public.organization_fields (
  id uuid primary key default gen_random_uuid(),
  label text not null check (label = btrim(label) and char_length(label) between 1 and 80),
  kind public.organization_field_kind not null,
  position integer not null default 0 check (position between 0 and 999),
  archived boolean not null default false
);
create unique index organization_fields_label_idx on public.organization_fields (lower(label));

create table public.organization_field_values (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  field_id uuid not null references public.organization_fields(id),
  value jsonb not null,
  primary key (organization_id, field_id)
);
create index organization_field_values_field_idx on public.organization_field_values(field_id);

alter table public.organization_fields enable row level security;
alter table public.organization_field_values enable row level security;

revoke all on public.organization_fields, public.organization_field_values from public, anon, authenticated;
grant select on public.organization_fields, public.organization_field_values to authenticated;
grant insert(label,kind,position), update(label,position,archived) on public.organization_fields to authenticated;
grant insert(organization_id,field_id,value), update(value), delete on public.organization_field_values to authenticated;

create policy "read organization field definitions" on public.organization_fields for select to authenticated
  using ((select private.is_workspace_admin()) or (not archived and (select private.workspace_can('operations','view'))));
create policy "define organization fields" on public.organization_fields for insert to authenticated
  with check ((select private.is_workspace_admin()));
create policy "manage organization field definitions" on public.organization_fields for update to authenticated
  using ((select private.is_workspace_admin())) with check ((select private.is_workspace_admin()));

create policy "read values for visible organizations" on public.organization_field_values for select to authenticated
  using ((select private.workspace_can('operations','view'))
    and exists (select 1 from public.organization_fields f where f.id=field_id and not f.archived)
    and exists (select 1 from public.organizations o where o.id=organization_id));
create policy "add organization field values" on public.organization_field_values for insert to authenticated
  with check ((select private.workspace_can('operations','edit')) and (select public.current_role()) in ('admin','staff')
    and exists (select 1 from public.organizations o where o.id=organization_id));
create policy "change organization field values" on public.organization_field_values for update to authenticated
  using ((select private.workspace_can('operations','edit')) and (select public.current_role()) in ('admin','staff'))
  with check ((select private.workspace_can('operations','edit')) and (select public.current_role()) in ('admin','staff'));
create policy "clear organization field values" on public.organization_field_values for delete to authenticated
  using ((select private.workspace_can('operations','edit')) and (select public.current_role()) in ('admin','staff')
    and exists (select 1 from public.organization_fields f where f.id=field_id and not f.archived)
    and exists (select 1 from public.organizations o where o.id=organization_id));

create function private.validate_organization_field_value() returns trigger
language plpgsql security definer set search_path='' as $$
declare definition public.organization_fields%rowtype;
begin
  if auth.uid() is not null and not private.workspace_can('operations','edit') then
    raise exception 'Editing is unavailable' using errcode='42501';
  end if;
  -- Serialize against archiving while keeping validation independent of caller grants.
  select * into definition from public.organization_fields
   where id=new.field_id for share;
  if not found or definition.archived then
    raise exception 'Choose an active field' using errcode='23514';
  end if;
  if (case definition.kind
    when 'text' then jsonb_typeof(new.value)='string' and char_length(btrim(new.value #>> '{}')) between 1 and 240
    when 'long_text' then jsonb_typeof(new.value)='string' and char_length(btrim(new.value #>> '{}')) between 1 and 4000
    when 'number' then jsonb_typeof(new.value)='number'
    when 'boolean' then jsonb_typeof(new.value)='boolean'
    when 'date' then jsonb_typeof(new.value)='string' and (new.value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$'
    else false end)
  then
    if definition.kind='date' then perform (new.value #>> '{}')::date; end if;
    return new;
  end if;
  raise exception 'The value does not match the field type' using errcode='23514';
end;
$$;
revoke all on function private.validate_organization_field_value() from public, anon, authenticated;
create trigger validate_organization_field_value before insert or update on public.organization_field_values
  for each row execute function private.validate_organization_field_value();
create trigger audit_organization_field_definition after insert or update on public.organization_fields
  for each row execute function private.audit_workspace_permissions();

-- An invoker RPC writes only the value even during an upsert. Row and column privileges still apply.
create function public.save_organization_field_value(record_id uuid, definition_id uuid, field_value text)
returns void language plpgsql security invoker set search_path='' as $$
begin
  insert into public.organization_field_values (organization_id,field_id,value)
  select record_id, f.id, case when f.kind in ('boolean','number') then field_value::jsonb else to_jsonb(field_value) end
  from public.organization_fields f where f.id=definition_id and not f.archived
  on conflict (organization_id,field_id) do update set value=excluded.value;
  if not found then raise exception 'Choose an active field' using errcode='23514'; end if;
end;
$$;
revoke all on function public.save_organization_field_value(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.save_organization_field_value(uuid,uuid,text) to authenticated;

commit;
