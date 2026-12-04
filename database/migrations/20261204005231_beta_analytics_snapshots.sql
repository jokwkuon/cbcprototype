-- REQ-004/008/013. Exact recorded cash, with the legacy receipt interpretation.
begin;
create table public.analytics_metrics (
  metric_key text not null,
  version integer not null check (version > 0),
  name text not null,
  formula text not null,
  units text not null,
  denominator text,
  date_basis text not null,
  source_relations text[] not null,
  approval_status text not null check (approval_status in ('existing-demo-convention','pending','approved')),
  primary key (metric_key, version)
);

insert into public.analytics_metrics values (
  'cash-received', 1, 'Cash received',
  'Sum the amounts of non-void cash receipts with receipt dates in the inclusive period.',
  'CAD', null, 'Recorded receipt date, grouped by calendar month.',
  array['public.cash_receipts'], 'existing-demo-convention'
);

create table public.analytics_snapshots (
  id uuid primary key default gen_random_uuid(),
  generated_by uuid not null references public.profiles(id),
  generating_role public.app_role not null,
  generated_at timestamptz not null default statement_timestamp(),
  metric_key text not null,
  metric_version integer not null,
  period_start date not null,
  period_end date not null,
  definition jsonb not null,
  results jsonb not null,
  foreign key (metric_key, metric_version) references public.analytics_metrics(metric_key, version),
  check (period_start <= period_end)
);
create index analytics_snapshots_metric_idx on public.analytics_snapshots(metric_key, metric_version);
create index analytics_snapshots_owner_idx on public.analytics_snapshots(generated_by, generated_at desc, id);

alter table public.analytics_metrics enable row level security;
alter table public.analytics_snapshots enable row level security;
revoke all on public.analytics_metrics, public.analytics_snapshots from public, anon, authenticated;
grant select on public.analytics_metrics, public.analytics_snapshots to authenticated;
create policy analytics_metrics_read on public.analytics_metrics for select to authenticated
using ((select public.current_role()) in ('admin','finance'));
create policy analytics_snapshots_read on public.analytics_snapshots for select to authenticated
using (generated_by = (select auth.uid()) and generating_role = (select public.current_role()) and generating_role in ('admin','finance'));

create function public.cash_received_by_month(period_start date, period_end date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare output jsonb;
begin
  if (select public.current_role()) not in ('admin','finance') or (select public.current_role()) is null then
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
    select date_trunc('month', received_on::timestamp) as month_start, sum(amount) amount, count(*) count
    from public.cash_receipts
    where not is_void and received_on between period_start and period_end
    group by 1
  ) monthly;
  return output;
end;
$$;

create function private.save_cash_received_snapshot(period_start date, period_end date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); actor_role public.app_role := private.active_profile_role(); saved uuid;
begin
  if actor is null or actor_role is null or actor_role not in ('admin','finance') then
    raise exception 'Finance access required' using errcode = '42501';
  end if;
  insert into public.analytics_snapshots (
    generated_by, generating_role, metric_key, metric_version, period_start, period_end, definition, results
  )
  select actor, actor_role, metric.metric_key, metric.version, period_start, period_end,
    to_jsonb(metric) || jsonb_build_object('group_by','month'),
    public.cash_received_by_month(period_start, period_end)
  from public.analytics_metrics metric where metric.metric_key = 'cash-received' and metric.version = 1
  returning id into strict saved;
  return saved;
end;
$$;

create function public.save_cash_received_snapshot(period_start date, period_end date) returns uuid
language sql security invoker set search_path = '' as $$
  select private.save_cash_received_snapshot(period_start, period_end)
$$;

revoke all on function public.cash_received_by_month(date,date),
  public.save_cash_received_snapshot(date,date), private.save_cash_received_snapshot(date,date)
from public, anon, authenticated;
grant execute on function public.cash_received_by_month(date,date),
  public.save_cash_received_snapshot(date,date), private.save_cash_received_snapshot(date,date) to authenticated;

commit;
