-- REQ-005/008/010. Additive event operations using canonical contact identities.
begin;

create table public.event_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and length(name) between 1 and 120)
);

insert into public.event_categories (name) values
  ('Black History Month Dinner'), ('Calgary Black Achievement Awards'),
  ('Monthly Speaker Series'), ('Scholarship ceremony'), ('Mentorship workshop'),
  ('Impact initiative'), ('Partner event'), ('Internal meeting'), ('Community outreach');

create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and length(name) between 1 and 160),
  category_id uuid not null references public.event_categories(id)
);
create index event_series_category_idx on public.event_series(category_id);

create table public.event_seasons (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.event_series(id),
  name text not null check (name = btrim(name) and length(name) between 1 and 100),
  unique (series_id, name)
);

create table public.event_instances (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.event_seasons(id),
  name text not null check (name = btrim(name) and length(name) between 1 and 160),
  starts_at timestamptz not null check (isfinite(starts_at)),
  venue text check (length(venue) <= 240),
  capacity integer check (capacity >= 0),
  funding_reference_id uuid unique,
  funding_reference_kind text generated always as ('Event'::text) stored,
  foreign key (funding_reference_id, funding_reference_kind) references public.funding_initiatives(id, kind),
  unique (season_id, starts_at, name)
);
create index event_instances_calendar_idx on public.event_instances(starts_at, id);

create table public.event_registrations (
  event_id uuid not null references public.event_instances(id),
  contact_id uuid not null references public.contacts(id),
  registered_at timestamptz not null default statement_timestamp() check (isfinite(registered_at)),
  cancelled_at timestamptz check (isfinite(cancelled_at)),
  checked_in_at timestamptz check (isfinite(checked_in_at)),
  check (cancelled_at is null or cancelled_at >= registered_at),
  check (checked_in_at is null or checked_in_at >= registered_at),
  check (cancelled_at is null or checked_in_at is null),
  primary key (event_id, contact_id)
);
create index event_registrations_contact_idx on public.event_registrations(contact_id);

do $$
declare relation text;
begin
  foreach relation in array array['event_categories','event_series','event_seasons','event_instances','event_registrations'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select, insert on public.%I to authenticated', relation);
    execute format('create policy event_read on public.%I for select to authenticated using ((select public.current_role()) in (%s))',
      relation, case when relation = 'event_registrations' then '''admin'',''staff''' else '''admin'',''staff'',''finance'',''viewer''' end);
    execute format('create policy event_insert on public.%I for insert to authenticated with check ((select public.current_role()) in (%s))',
      relation, case when relation = 'event_categories' then '''admin''' else '''admin'',''staff''' end);
  end loop;
end;
$$;

-- Only check-in and cancellation are editable. The event, contact, and
-- registration timestamp remain stable when concurrent edits are attempted.
grant update (checked_in_at, cancelled_at) on public.event_registrations to authenticated;
create policy event_registration_update on public.event_registrations for update to authenticated
using ((select public.current_role()) in ('admin','staff'))
with check ((select public.current_role()) in ('admin','staff'));

commit;
