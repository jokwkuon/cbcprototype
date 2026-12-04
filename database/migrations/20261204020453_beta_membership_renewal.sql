-- REQ-008/009: append a successor term and preserve its linked history.
begin;
alter table public.memberships add column renewed_from_id uuid unique references public.memberships(id);

create function private.guard_membership_renewal() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare prior public.memberships%rowtype;
begin
  if tg_op = 'UPDATE' then
    if new.renewed_from_id is distinct from old.renewed_from_id then
      raise exception 'A renewal link cannot be changed' using errcode = '23514';
    end if;
    if (new.contact_id, new.member_organization_id, new.start_date)
      is distinct from (old.contact_id, old.member_organization_id, old.start_date)
      and (old.renewed_from_id is not null or exists (
        select 1 from public.memberships where renewed_from_id = old.id
      )) then
      raise exception 'Linked membership identities and start dates cannot change' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.renewed_from_id is null then return new; end if;
  select * into prior from public.memberships where id = new.renewed_from_id for update;
  if not found
    or new.contact_id is distinct from prior.contact_id
    or new.member_organization_id is distinct from prior.member_organization_id
    or new.start_date <= prior.start_date then
    raise exception 'A renewed term requires the same member and a later start date' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_membership_renewal() from public, anon, authenticated;
create trigger membership_renewal_guard before insert or update on public.memberships
for each row execute function private.guard_membership_renewal();
commit;
