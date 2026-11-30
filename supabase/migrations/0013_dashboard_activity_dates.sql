-- =====================================================================
-- 0013: coach dashboard — logging recency uses the date of the activity, not the time it was entered — routine status for every client + triage flags
-- SECURITY INVOKER: row-level security decides which clients appear.
-- =====================================================================
drop function if exists public.coach_dashboard();
create or replace function public.coach_dashboard()
returns table (
  client_id uuid, full_name text, program text, enrolment_status public.enrolment_status,
  coach_id uuid, coach_name text, start_date date, event_date date, days_to_event int,
  latest_weight numeric, first_weight numeric, weekly_rate_kg numeric, last_weigh_in date,
  meal_logs_7d int, movement_logs_7d int, checkins_7d int, last_log_on date,
  avg_energy_7d numeric, last_review_at timestamptz, plan_status_this_week public.plan_status,
  safety public.clearance_status, consent_ok boolean, paused_today boolean, flags text[], priority int
)
language sql stable security invoker set search_path = '' as $$
with today as (select public.ist_today() d),
base as (
  select e.client_id, c.full_name, p.name program, e.status, e.coach_id, pr.full_name coach_name,
         e.start_date, e.event_date
  from public.enrolments e
  join public.clients c on c.id = e.client_id and c.erased_at is null
  join public.programs p on p.id = e.program_id
  left join public.profiles pr on pr.id = e.coach_id
  where e.status in ('trial', 'active', 'paused')
),
w as (
  select b.client_id,
    (select m.weight_kg from public.measurements m where m.client_id = b.client_id and m.weight_kg is not null order by m.measured_on desc, m.created_at desc limit 1) w_now,
    (select m.measured_on from public.measurements m where m.client_id = b.client_id and m.weight_kg is not null order by m.measured_on desc, m.created_at desc limit 1) d_now,
    (select m.weight_kg from public.measurements m, today where m.client_id = b.client_id and m.weight_kg is not null and m.measured_on <= today.d - 14 order by m.measured_on desc limit 1) w_14,
    (select m.measured_on from public.measurements m, today where m.client_id = b.client_id and m.weight_kg is not null and m.measured_on <= today.d - 14 order by m.measured_on desc limit 1) d_14,
    coalesce((select m.weight_kg from public.measurements m where m.client_id = b.client_id and m.weight_kg is not null order by m.measured_on asc limit 1),
             (select i.weight_kg from public.client_intake i where i.client_id = b.client_id)) w_first
  from base b
),
act as (
  select b.client_id,
    (select count(*) from public.meal_logs l, today where l.client_id = b.client_id and (l.eaten_at at time zone 'Asia/Kolkata')::date > today.d - 7)::int ml7,
    (select count(*) from public.movement_logs l, today where l.client_id = b.client_id and l.performed_on > today.d - 7)::int mv7,
    (select count(*) from public.daily_checkins l, today where l.client_id = b.client_id and l.day > today.d - 7)::int ck7,
    greatest((select max((l.eaten_at at time zone 'Asia/Kolkata')::date) from public.meal_logs l where l.client_id = b.client_id),
             (select max(l.performed_on) from public.movement_logs l where l.client_id = b.client_id),
             (select max(l.day) from public.daily_checkins l where l.client_id = b.client_id)) last_log,
    (select round(avg(l.energy), 1) from public.daily_checkins l, today where l.client_id = b.client_id and l.day > today.d - 7) energy7,
    (select max(r.created_at) from public.reviews r where r.client_id = b.client_id) last_review,
    (select pl.status from public.plans pl, today where pl.client_id = b.client_id
       and pl.week_start <= today.d and pl.week_start > today.d - 7 and pl.status <> 'archived'
       order by case pl.status when 'published' then 0 when 'approved' then 1 else 2 end limit 1) plan_status,
    (select s.clearance from public.safety_screens s where s.client_id = b.client_id) safety,
    public.has_consent(b.client_id, 'coaching_core') consent_ok,
    exists (select 1 from public.pauses pa, today where pa.client_id = b.client_id and today.d between pa.starts_on and pa.ends_on) paused
  from base b
),
calc as (
  select b.*, w.w_now, w.w_first, w.d_now, a.ml7, a.mv7, a.ck7, a.last_log, a.energy7, a.last_review,
    a.plan_status, a.safety, a.consent_ok, a.paused,
    case when w.w_14 is not null and w.d_now > w.d_14
      then round((w.w_now - w.w_14) / ((w.d_now - w.d_14) / 7.0), 2) end rate,
    (b.event_date - (select d from today)) dte
  from base b join w using (client_id) join act a using (client_id)
)
select c.client_id, c.full_name, c.program, c.status, c.coach_id, c.coach_name, c.start_date, c.event_date, c.dte,
  c.w_now, c.w_first, c.rate, c.d_now, c.ml7, c.mv7, c.ck7, c.last_log, c.energy7, c.last_review, c.plan_status,
  c.safety, c.consent_ok, c.paused,
  array_remove(array[
    case when not c.consent_ok then 'consent_missing' end,
    case when c.safety is null then 'safety_screen_missing' when c.safety = 'required' then 'clearance_required' end,
    case when c.rate is not null and c.rate < -1.0 then 'rapid_loss' end,
    case when c.rate is not null and c.rate > 0.5 then 'weight_rising' end,
    case when not c.paused and (c.last_log is null or c.last_log < (select d from today) - 1) then 'no_logs_48h' end,
    case when c.energy7 is not null and c.energy7 <= 2 then 'low_energy' end,
    case when c.last_review is null or c.last_review < now() - interval '7 days' then 'review_due' end,
    case when c.plan_status is distinct from 'published' then 'no_published_plan' end,
    case when c.d_now is null or c.d_now < (select d from today) - 10 then 'weigh_in_due' end,
    case when c.dte between 0 and 14 then 'event_within_14d' end
  ], null) flags,
  ( (case when c.rate < -1.0 then 50 else 0 end) + (case when c.safety = 'required' or c.safety is null then 40 else 0 end)
  + (case when not c.consent_ok then 40 else 0 end) + (case when c.energy7 <= 2 then 25 else 0 end)
  + (case when not c.paused and (c.last_log is null or c.last_log < (select d from today) - 1) then 15 else 0 end)
  + (case when c.last_review is null or c.last_review < now() - interval '7 days' then 10 else 0 end)
  + (case when c.plan_status is distinct from 'published' then 10 else 0 end)
  + (case when c.dte between 0 and 14 then 5 else 0 end) )::int priority
from calc c
order by priority desc, c.full_name;
$$;

grant execute on function public.coach_dashboard() to authenticated;
