-- REQ-001/002/008/009/010/011/014. Explicit classifications and additional affiliations.
begin;
create table public.directory_classifications (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid references public.contacts(id) on delete cascade,
 organization_id uuid references public.organizations(id) on delete cascade,
 classification text not null,
 created_at timestamptz not null default now(),
 check (num_nonnulls(contact_id,organization_id)=1),
 check (
  (contact_id is not null and classification in ('Sponsor','Scholarship recipient','Alumni','Mentor','Mentee','Member','Team member','Board member','Volunteer'))
  or (organization_id is not null and classification in ('Sponsor','Member','Partner organization'))
 ),
 unique nulls not distinct(contact_id,organization_id,classification)
);
create index directory_classification_filter_idx on public.directory_classifications(classification,id);
create index directory_classifications_organization_idx on public.directory_classifications(organization_id);

create table public.contact_affiliations (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references public.contacts(id) on delete cascade,
 organization_id uuid not null references public.organizations(id) on delete cascade,
 relationship text not null check (length(btrim(relationship)) between 1 and 120),
 started_on date check (isfinite(started_on)),
 ended_on date check (isfinite(ended_on)),
 created_at timestamptz not null default now(),
 check (ended_on is null or started_on is null or ended_on>=started_on),
 unique nulls not distinct(contact_id,organization_id,relationship,started_on)
);
create index contact_affiliations_organization_idx on public.contact_affiliations(organization_id);

do $$
declare relation text;
begin
 foreach relation in array array['directory_classifications','contact_affiliations'] loop
  execute format('alter table public.%I enable row level security',relation);
  execute format('revoke all on public.%I from public,anon,authenticated',relation);
  execute format('grant select,insert,delete on public.%I to authenticated',relation);
  execute format('create policy "directory access" on public.%I for select to authenticated
    using ((select private.workspace_can(''operations'',''view'')))',relation);
  execute format('create policy "directory additions" on public.%I for insert to authenticated
    with check ((select private.workspace_can(''operations'',''create'')) and (select public.current_role()) in (''admin'',''staff''))',relation);
  execute format('create policy "directory corrections" on public.%I for delete to authenticated
    using ((select private.workspace_can(''operations'',''edit'')) and (select public.current_role()) in (''admin'',''staff''))',relation);
 end loop;
end
$$;

create function private.directory_classification_access(label text) returns boolean
language sql stable security invoker set search_path='' as $$
 select case label
  when 'Scholarship recipient' then private.workspace_can('scholarship','restricted')
  when 'Alumni' then private.workspace_can('scholarship','restricted')
  when 'Mentor' then private.workspace_can('mentorship','restricted')
  when 'Mentee' then private.workspace_can('mentorship','restricted')
  when 'Board member' then private.workspace_can('leadership','restricted')
  else true end
$$;
revoke all on function private.directory_classification_access(text) from public,anon,authenticated;
grant execute on function private.directory_classification_access(text) to authenticated;
create policy "specialist labels follow workspace access" on public.directory_classifications as restrictive for all to authenticated
 using(private.directory_classification_access(classification))
 with check(private.directory_classification_access(classification));

create view public.directory_classification_details with(security_invoker=true) as
 select d.id,d.contact_id,d.organization_id,d.classification,
   case when d.contact_id is not null then concat_ws(' ',c.first_name,c.last_name) else o.name end as display_name
 from public.directory_classifications d
 left join public.contacts c on c.id=d.contact_id
 left join public.organizations o on o.id=d.organization_id;
revoke all on public.directory_classification_details from public,anon,authenticated;
grant select on public.directory_classification_details to authenticated;
commit;
