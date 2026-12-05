-- REQ-004/008/012/013. Finance scope, including privileged import and snapshot paths.
begin;

-- Older commitments and snapshots require review. New records use the Finance workspace.
alter table public.contributions add column finance_classified boolean not null default false;
alter table public.contributions alter column finance_classified set default true;
alter table public.analytics_snapshots add column finance_classified boolean not null default false;
alter table public.analytics_snapshots alter column finance_classified set default true;

revoke insert,update on public.contributions from authenticated;
grant insert (id,organization_id,contact_id,contribution_date,amount,currency,contribution_type,
 sponsorship_level,funding_status,program_id,event_id,agreement_start,agreement_end,renewal_date,notes)
 on public.contributions to authenticated;
grant update (id,organization_id,contact_id,contribution_date,amount,currency,contribution_type,
 sponsorship_level,funding_status,program_id,event_id,agreement_start,agreement_end,renewal_date,notes)
 on public.contributions to authenticated;

create function private.finance_can(capability public.workspace_capability) returns boolean
language sql stable security invoker set search_path='' as $$
  select private.workspace_can('finance','view') and private.workspace_can('finance','restricted')
    and private.workspace_can('finance',capability)
$$;
revoke all on function private.finance_can(public.workspace_capability) from public,anon,authenticated;
grant execute on function private.finance_can(public.workspace_capability) to authenticated;

create policy "classified finance read" on public.contributions as restrictive for select to authenticated
 using (finance_classified and (select private.finance_can('view')));
create policy "classified finance create" on public.contributions as restrictive for insert to authenticated
 with check (finance_classified and (select private.finance_can('create')));
create policy "classified finance edit" on public.contributions as restrictive for update to authenticated
 using (finance_classified and (select private.finance_can('edit')))
 with check (finance_classified and (select private.finance_can('edit')));

-- RLS-protected parent lookup ensures children never outlive the parent's authorization.
do $$
declare t text;
begin
  for t in select unnest(array['cash_receipts','giving_document_links']) loop
    execute format('create policy "classified finance read" on public.%I as restrictive for select to authenticated using
      (exists(select 1 from public.contributions c where c.id=contribution_id))',t);
    execute format('create policy "classified finance create" on public.%I as restrictive for insert to authenticated with check
      ((select private.finance_can(''create'')) and exists(select 1 from public.contributions c where c.id=contribution_id))',t);
    execute format('create policy "classified finance edit" on public.%I as restrictive for update to authenticated using
      ((select private.finance_can(''edit'')) and exists(select 1 from public.contributions c where c.id=contribution_id)) with check
      ((select private.finance_can(''edit'')) and exists(select 1 from public.contributions c where c.id=contribution_id))',t);
  end loop;
end
$$;

create policy "finance-linked documents follow commitment" on public.documents as restrictive for all to authenticated
 using (agreement_id is null or exists(select 1 from public.contributions c where c.id=agreement_id))
 with check (agreement_id is null or exists(select 1 from public.contributions c where c.id=agreement_id));
create policy "finance import visibility" on public.document_imports as restrictive for select to authenticated
 using (target is distinct from 'contribution' or (select private.finance_can('view')));
create policy "scoped metrics" on public.analytics_metrics as restrictive for select to authenticated
 using ((select private.finance_can('view')));
create policy "scoped snapshots" on public.analytics_snapshots as restrictive for select to authenticated
 using (finance_classified and (select private.finance_can('view')));

create function private.finance_review_queue()
returns table(id uuid, created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select c.id,c.created_at from public.contributions c
  where (select private.is_workspace_admin()) and not c.finance_classified
  order by c.created_at,c.id limit 100
$$;
create function public.finance_review_queue()
returns table(id uuid, created_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from private.finance_review_queue() $$;
revoke all on function private.finance_review_queue(),public.finance_review_queue() from public,anon,authenticated;
grant execute on function private.finance_review_queue(),public.finance_review_queue() to authenticated;

create function private.approve_finance_classification(record_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(41873,1);
  if not private.is_workspace_admin() then
    raise exception 'Administrative access denied' using errcode='42501';
  end if;
  update public.contributions set finance_classified=true where id=record_id and not finance_classified;
  if not found then raise exception 'Pending record unavailable' using errcode='22023'; end if;
  insert into public.workspace_permission_audit(actor_id,entity,action,before_values,after_values)
  values(auth.uid(),'contributions','classify',
    jsonb_build_object('id',record_id,'classified',false),
    jsonb_build_object('id',record_id,'workspace','finance','classification','restricted'));
end
$$;
create function public.approve_finance_classification(record_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.approve_finance_classification(record_id) $$;
revoke all on function private.approve_finance_classification(uuid),public.approve_finance_classification(uuid)
 from public,anon,authenticated;
grant execute on function private.approve_finance_classification(uuid),public.approve_finance_classification(uuid) to authenticated;

create function public.finance_access(capability public.workspace_capability default 'view') returns boolean
language sql stable security invoker set search_path='' as $$ select private.finance_can(capability) $$;
revoke all on function public.finance_access(public.workspace_capability) from public,anon,authenticated;
grant execute on function public.finance_access(public.workspace_capability) to authenticated;

create or replace function public.giving_summary(p_year integer,p_organization_id uuid default null,p_contact_id uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare today date:=public.activity_today(); cutoff date;start_date date;prior_end date;current_cash numeric;prior_cash numeric;lifetime numeric;pledged numeric;outstanding numeric;in_kind numeric;
begin
 if public.current_role() is not null and not private.finance_can('view') then
   raise exception 'Finance access required' using errcode='42501';
 end if;
 if p_year is null or p_year<2 or p_year>9999 then raise exception 'Invalid calendar year.' using errcode='22023'; end if;
 start_date:=make_date(p_year,1,1);cutoff:=least(today,make_date(p_year,12,31));
 prior_end:=(cutoff-interval '1 year')::date;
 with eligible as(select id from public.contributions where (p_organization_id is null or organization_id=p_organization_id) and (p_contact_id is null or contact_id=p_contact_id))
 select coalesce(sum(r.amount) filter(where r.received_on between start_date and cutoff),0),
 coalesce(sum(r.amount) filter(where r.received_on between (start_date-interval '1 year')::date and prior_end),0),
 coalesce(sum(r.amount),0) into current_cash,prior_cash,lifetime
 from public.cash_receipts r join eligible c on c.id=r.contribution_id where not r.is_void and r.received_on<=today;
 select coalesce(sum(d.pledged::numeric),0),coalesce(sum(d.outstanding::numeric),0),
 coalesce(sum(amount::numeric) filter(where contribution_type='In-Kind' and funding_status<>'Cancelled'),0)
 into pledged,outstanding,in_kind from public.contribution_details d where (p_organization_id is null or organization_id=p_organization_id) and (p_contact_id is null or contact_id=p_contact_id);
 return jsonb_build_object('year',p_year,'as_of',today,'period_end',cutoff,'prior_period_end',prior_end,'currency','CAD',
 'annual_cash',current_cash::text,'prior_cash',prior_cash::text,'lifetime_cash',lifetime::text,
 'pledged',pledged::text,'outstanding',outstanding::text,'in_kind_declared',in_kind::text,
 'yoy_delta',(current_cash-prior_cash)::text,'yoy_percent',case when prior_cash=0 or cutoff<start_date then null else round((current_cash-prior_cash)*100/prior_cash,2)::text end,
 'comparison_basis',case when cutoff<start_date then 'Period not started' when extract(year from today)=p_year then 'Comparable YTD' else 'Full calendar year' end);
end $$;

create or replace function private.approve_pdf_import(import_id uuid, expected_revision integer, fields jsonb)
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
  if draft.target='contribution' and not private.finance_can('create') then
    raise exception 'Finance access required' using errcode='42501';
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

create or replace function public.cash_received_by_month(period_start date, period_end date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare output jsonb;
begin
  if (select public.current_role()) not in ('admin','finance') or (select public.current_role()) is null or not private.finance_can('view') then
    raise exception 'Finance access required' using errcode = '42501';
  end if;
  if period_start is null or period_end is null or not isfinite(period_start) or not isfinite(period_end)
     or period_start < date '1900-01-01' or period_start > period_end or period_end - period_start > 3660 then
    raise exception 'Choose an ordered date range of ten years or less' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'month', to_char(month_start, 'YYYY-MM'), 'amount', round(amount, 2)::text, 'receipt_count', count
  ) order by month_start), '[]'::jsonb) into output
  from (
    select date_trunc('month', received_on::timestamp) as month_start, sum(r.amount) amount, count(*) count
    from public.cash_receipts r join public.contributions c on c.id=r.contribution_id
    where c.finance_classified and not r.is_void and r.received_on between period_start and period_end
    group by 1
  ) monthly;
  return output;
end;
$$;

commit;
