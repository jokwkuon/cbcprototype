-- REQ-008/010/011/013/015. Close catalog reads and expose scoped attendance counts.
begin;
create policy "program workspace read" on public.programs as restrictive for select to authenticated
 using (private.workspace_can(workspace_slug,'view'));
create policy "cohort workspace read" on public.program_cohorts as restrictive for select to authenticated
 using (exists(select 1 from public.programs p where p.id=program_id));

-- Pair access and program access are independent. De-identify links across workspaces.
create or replace view public.mentorship_details with(security_invoker=true) as
select p.id,p.organization_id,p.mentor_id,p.mentee_id,pr.id as program_id,c.id as cohort_id,p.start_date,p.target_end_date,
 p.status,p.checkin_frequency,p.issues,p.next_action,p.action_due_date,p.created_at,p.updated_at,
 concat_ws(' ',m.first_name,m.last_name) as mentor_name,concat_ws(' ',n.first_name,n.last_name) as mentee_name,
 o.name as organization_name,pr.name as program_name,c.label as cohort_label,
 (select max(checked_in_on) from public.mentorship_checkins x where x.pair_id=p.id) as last_checkin,
 (select count(*) from public.mentorship_checkins x where x.pair_id=p.id) as checkins_completed,
 (select mentor_satisfaction from public.mentorship_checkins x where x.pair_id=p.id order by checked_in_on desc,id limit 1) as mentor_satisfaction,
 (select mentee_satisfaction from public.mentorship_checkins x where x.pair_id=p.id order by checked_in_on desc,id limit 1) as mentee_satisfaction
from public.mentorship_pairs p
join public.contacts m on m.id=p.mentor_id join public.contacts n on n.id=p.mentee_id
join public.organizations o on o.id=p.organization_id
left join public.programs pr on pr.id=p.program_id left join public.program_cohorts c on c.id=p.cohort_id;

create or replace view public.program_recipient_details with(security_invoker=true) as
select r.id,r.name,r.contact_id,r.organization_id,r.alumni_since,r.notes,r.created_at,r.updated_at,
 case when c.id is not null then concat_ws(' ',c.first_name,c.last_name) else r.name end as display_name,
 coalesce(r.organization_id,c.organization_id) as linked_organization_id,o.name as organization_name,
 case when r.contact_id is null then null else public.activity_last_contact(p_contact_id=>r.contact_id) end as last_contact,
 case when r.contact_id is null then null else (select count(*) from public.activity_contacts ac join public.activities a on a.id=ac.activity_id where ac.contact_id=r.contact_id and a.occurred_at<=statement_timestamp()) end as recorded_interactions,
 case when r.contact_id is null or r.alumni_since is null or not (select private.finance_can('view')) then null else
  (select coalesce(sum(cr.amount),0)::text from public.contributions co join public.cash_receipts cr on cr.contribution_id=co.id
   where co.contact_id=r.contact_id and co.contribution_type='Cash' and not cr.is_void and cr.received_on between r.alumni_since and public.activity_today()) end as alumni_cash
from public.program_recipients r left join public.contacts c on c.id=r.contact_id
left join public.organizations o on o.id=coalesce(r.organization_id,c.organization_id);

create view public.event_attendance_summary with(security_invoker=true) as
select e.id,e.name,e.starts_at,e.workspace_slug,c.name as category,
 count(r.contact_id) filter (where r.cancelled_at is null) as reservations,
 count(r.checked_in_at) as checked_in,
 count(r.cancelled_at) as cancellations
from public.event_instances e join public.event_seasons n on n.id=e.season_id
 join public.event_series s on s.id=n.series_id join public.event_categories c on c.id=s.category_id
 left join public.event_registrations r on r.event_id=e.id
where (select public.current_role()) in ('admin','staff')
group by e.id,c.id;

create view public.event_attendance_exports with(security_invoker=true) as
 select s.* from public.event_attendance_summary s where private.workspace_can(s.workspace_slug,'export');

revoke all on public.event_attendance_summary,public.event_attendance_exports from public,anon,authenticated;
grant select on public.event_attendance_summary,public.event_attendance_exports to authenticated;
commit;
