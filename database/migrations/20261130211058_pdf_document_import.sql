-- REQ-001/002/004/008/012. Fictional-data prototype.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cbc-import-pdfs', 'cbc-import-pdfs', false, 4194304, array['application/pdf']);

create table public.document_imports (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null references public.profiles(id),
  original_filename text not null check (length(original_filename) between 1 and 255),
  storage_path text generated always as (id::text || '.pdf') stored unique,
  mime_type text not null default 'application/pdf' check (mime_type = 'application/pdf'),
  file_size integer not null check (file_size between 1 and 4194304),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  status text not null default 'upload_pending'
    check (status in ('upload_pending','uploaded','extracting','review','failed','paused','approved')),
  classification text check (classification in ('organization','contact','contribution','document')),
  target text check (target in ('organization','contact','contribution','document')),
  extraction jsonb not null default '{}',
  review_values jsonb,
  issue text,
  attempt uuid,
  started_at timestamptz,
  revision integer not null default 0,
  document_id uuid unique references public.documents(id),
  record_id uuid,
  approved_at timestamptz,
  unique (uploaded_by, sha256)
);

alter table public.document_imports enable row level security;
revoke all on public.document_imports from public, anon, authenticated;
grant select on public.document_imports to authenticated;
grant select, insert, update on public.document_imports to service_role;
create policy "import owner reads active drafts" on public.document_imports
  for select to authenticated using (
    uploaded_by = (select auth.uid()) and (select public.current_role()) in ('admin','staff','finance')
  );

-- The bucket has no authenticated object policies. The application verifies access
-- against both the import and current document metadata before serving approved originals.
create function private.approve_pdf_import(import_id uuid, expected_revision integer, fields jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  draft public.document_imports%rowtype;
  actor uuid := auth.uid();
  actor_role public.app_role;
  entity uuid;
  org uuid;
  person uuid;
  agreement uuid;
  result uuid;
begin
  select role into actor_role from public.profiles where id = actor and is_active for share;
  select * into draft from public.document_imports where id = import_id and uploaded_by = actor for update;
  if draft.id is null or actor_role is null
    or (draft.target in ('organization','contact') and actor_role not in ('admin','staff'))
    or (draft.target = 'contribution' and actor_role not in ('admin','finance'))
    or (draft.target = 'document' and actor_role not in ('admin','staff')) then
    raise exception 'Import access denied' using errcode = '42501';
  end if;
  if draft.status = 'approved' then return draft.document_id; end if;
  if draft.status <> 'review' or draft.revision <> expected_revision then
    raise exception 'Import has changed' using errcode = '40001';
  end if;

  case draft.target
    when 'organization' then
      insert into public.organizations (name, organization_type, industry, website, location)
      values (fields->>'name', fields->>'organization_type', fields->>'industry', fields->>'website', fields->>'location')
      returning id into org;
      entity := org;
    when 'contact' then
      org := (fields->>'organization_id')::uuid;
      insert into public.contacts (first_name, last_name, title, email, phone, organization_id)
      values (fields->>'first_name', fields->>'last_name', fields->>'title', fields->>'email', fields->>'phone', org)
      returning id into person;
      entity := person;
    when 'contribution' then
      org := (fields->>'organization_id')::uuid;
      insert into public.contributions (organization_id, contribution_date, amount, contribution_type,
        funding_status, sponsorship_level, agreement_start, agreement_end, renewal_date)
      values (org, (fields->>'contribution_date')::date, (fields->>'amount')::numeric,
        fields->>'contribution_type', fields->>'funding_status', fields->>'sponsorship_level',
        (fields->>'agreement_start')::date, (fields->>'agreement_end')::date, (fields->>'renewal_date')::date)
      returning id into agreement;
      entity := agreement;
    when 'document' then null;
    else raise exception 'Select an import destination' using errcode = '23514';
  end case;

  insert into public.documents (name, document_type, organization_id, contact_id, agreement_id, uploaded_by)
  values (coalesce(nullif(trim(fields->>'document_name'), ''), draft.original_filename),
    case draft.target when 'organization' then 'Organization profile' when 'contact' then 'Contact profile'
      when 'contribution' then 'Sponsorship or giving' else 'PDF' end, org, person, agreement, actor)
  returning id into result;

  update public.document_imports set status = 'approved', document_id = result,
    record_id = coalesce(entity, result), approved_at = now(), review_values = null,
    extraction = '{}', revision = revision + 1 where id = draft.id;
  return result;
end;
$$;

revoke all on function private.approve_pdf_import(uuid, integer, jsonb) from public, anon, authenticated;

-- Expose the invoker wrapper only. The private routine derives the actor from the JWT.
create function public.approve_pdf_import(import_id uuid, expected_revision integer, fields jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.approve_pdf_import(import_id, expected_revision, fields)
$$;
grant execute on function private.approve_pdf_import(uuid, integer, jsonb) to authenticated;
revoke all on function public.approve_pdf_import(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.approve_pdf_import(uuid, integer, jsonb) to authenticated;

commit;
