-- REQ-008/009. Keep approved membership role limits and require explicit Membership access.
begin;

create policy "membership workspace read" on public.memberships as restrictive for select to authenticated
  using ((select private.workspace_can('membership','view')));
create policy "membership workspace create" on public.memberships as restrictive for insert to authenticated
  with check ((select private.workspace_can('membership','create')));
create policy "membership workspace edit" on public.memberships as restrictive for update to authenticated
  using ((select private.workspace_can('membership','edit')))
  with check ((select private.workspace_can('membership','edit')));

commit;
