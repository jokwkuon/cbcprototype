-- REQ-008/012: controlled local file library. Browser identities have zero
-- access to bucket objects and cannot insert metadata for unvalidated objects.
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cbc-workspace-files', 'cbc-workspace-files', false, 4194304, array['application/pdf','image/png','image/jpeg']);

create table public.workspace_files (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id),
  name text not null check (length(name) between 1 and 180),
  content_type text not null check (content_type in ('application/pdf','image/png','image/jpeg')),
  file_size integer not null check (file_size between 1 and 4194304),
  created_at timestamptz not null default statement_timestamp(),
  trashed boolean not null default false
);
create index workspace_files_owner_created_idx on public.workspace_files(owner_id, trashed, created_at desc, id);

alter table public.workspace_files enable row level security;
revoke all on public.workspace_files from public, anon, authenticated;
grant select, update (trashed) on public.workspace_files to authenticated;
grant select, insert on public.workspace_files to service_role;
create policy workspace_file_owner_read on public.workspace_files for select to authenticated
using (owner_id = (select auth.uid()) and (select public.current_role()) is not null);
create policy workspace_file_owner_trash on public.workspace_files for update to authenticated
using (owner_id = (select auth.uid()) and (select public.current_role()) in ('admin','staff','finance'))
with check (owner_id = (select auth.uid()) and (select public.current_role()) in ('admin','staff','finance'));
commit;
