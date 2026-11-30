alter table public.enrolments add column if not exists goal_weight_kg numeric(5,1) check (goal_weight_kg between 30 and 250);

alter table public.reviews drop constraint if exists reviews_kind_check;
alter table public.reviews add constraint reviews_kind_check check (kind in ('routine_weekly', 'triage', 'check_in_call', 'note'));

create table if not exists public.plan_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  meals jsonb not null default '[]'::jsonb,
  kcal_per_day numeric,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.plan_templates enable row level security;
create policy pt_read on public.plan_templates for select to authenticated using ((select public.is_staff()));
create policy pt_insert on public.plan_templates for insert to authenticated with check ((select public.is_staff()) and created_by = (select auth.uid()));
create policy pt_change on public.plan_templates for update to authenticated using (created_by = (select auth.uid()) or (select public.is_admin())) with check (created_by = (select auth.uid()) or (select public.is_admin()));
create policy pt_delete on public.plan_templates for delete to authenticated using (created_by = (select auth.uid()) or (select public.is_admin()));
create index if not exists plan_templates_creator_idx on public.plan_templates(created_by);

create or replace function public.client_daily(cid uuid, days int default 28)
returns table (day date, kcal numeric, protein numeric, meals int, on_plan int, off_plan int, skipped int,
  move_min int, burn numeric, steps int, water numeric, sleep numeric, energy int, mood int, hunger int)
language sql stable security invoker set search_path = '' as $$
  with dd as (select (public.ist_today() - i) as dt from generate_series(0, days - 1) as i),
  m as (
    select (l.eaten_at at time zone 'Asia/Kolkata')::date as dt, sum(coalesce(l.kcal_est, 0)) as kcal,
      sum(coalesce((r.per_serving->>'protein_g')::numeric * coalesce(l.servings, 1), 0)) as protein,
      count(*) filter (where l.adherence <> 'skipped') as meals,
      count(*) filter (where l.adherence in ('as_planned', 'swapped')) as on_plan,
      count(*) filter (where l.adherence in ('extra', 'unplanned')) as off_plan,
      count(*) filter (where l.adherence = 'skipped') as skipped
    from public.meal_logs l left join public.recipes r on r.id = l.recipe_id
    where l.client_id = cid group by 1),
  v as (
    select ml.performed_on as dt, sum(coalesce(ml.minutes, 0)) as mins, sum(coalesce(ml.kcal_user, ml.kcal_gross_est, 0)) as burn, sum(coalesce(ml.steps, 0)) as stp
    from public.movement_logs ml where ml.client_id = cid group by 1)
  select dd.dt, m.kcal, round(m.protein, 1), coalesce(m.meals, 0)::int, coalesce(m.on_plan, 0)::int, coalesce(m.off_plan, 0)::int, coalesce(m.skipped, 0)::int,
    coalesce(v.mins, 0)::int, v.burn, nullif(v.stp, 0)::int, c.water_l, c.sleep_h, c.energy, c.mood, c.hunger
  from dd left join m on m.dt = dd.dt left join v on v.dt = dd.dt
  left join public.daily_checkins c on c.client_id = cid and c.day = dd.dt
  order by dd.dt
$$;
grant execute on function public.client_daily(uuid, int) to authenticated;
revoke execute on function public.client_daily(uuid, int) from anon, public;

-- Consecutive days with any log, ending today (or yesterday if nothing is logged yet today)
create or replace function public.client_streak(cid uuid) returns int
language sql stable security invoker set search_path = '' as $$
  with f as (
    select i, exists (select 1 from public.meal_logs l where l.client_id = cid and (l.eaten_at at time zone 'Asia/Kolkata')::date = public.ist_today() - i)
           or exists (select 1 from public.movement_logs l where l.client_id = cid and l.performed_on = public.ist_today() - i)
           or exists (select 1 from public.daily_checkins l where l.client_id = cid and l.day = public.ist_today() - i) as has
    from generate_series(0, 89) as i),
  s as (select case when (select has from f where i = 0) then 0 else 1 end as st)
  select (coalesce((select min(f.i) from f, s where f.i >= s.st and not f.has), 90) - (select st from s))::int
$$;
grant execute on function public.client_streak(uuid) to authenticated;
revoke execute on function public.client_streak(uuid) from anon, public;

create or replace function public.coach_roster()
returns table (client_id uuid, full_name text, phone text, whatsapp text, program text, enrolment_status public.enrolment_status,
  start_date date, event_date date, days_to_event int, first_weight numeric, latest_weight numeric, goal_weight numeric,
  weekly_rate_kg numeric, last_log_on date, adherence_7d int, streak int, kcal_target int, kcal_avg_7d int,
  plan_status public.plan_status, safety public.clearance_status, paused_today boolean, flags text[], priority int)
language sql stable security invoker set search_path = '' as $$
  select d.client_id, d.full_name, c.phone, c.whatsapp, d.program, d.enrolment_status, d.start_date, d.event_date, d.days_to_event,
    d.first_weight, d.latest_weight, e.goal_weight_kg, d.weekly_rate_kg, d.last_log_on,
    (select case when count(*) filter (where l.adherence <> 'unplanned') = 0 then null
       else round(100.0 * count(*) filter (where l.adherence in ('as_planned', 'swapped')) / count(*) filter (where l.adherence <> 'unplanned')) end
     from public.meal_logs l where l.client_id = d.client_id and (l.eaten_at at time zone 'Asia/Kolkata')::date > public.ist_today() - 7)::int,
    public.client_streak(d.client_id),
    (select t.kcal from public.targets t where t.client_id = d.client_id order by t.created_at desc limit 1),
    (select round(avg(x.k)) from (select sum(l.kcal_est) as k from public.meal_logs l where l.client_id = d.client_id
       and (l.eaten_at at time zone 'Asia/Kolkata')::date > public.ist_today() - 7 group by (l.eaten_at at time zone 'Asia/Kolkata')::date) x)::int,
    d.plan_status_this_week, d.safety, d.paused_today, d.flags, d.priority
  from public.coach_dashboard() d
  join public.clients c on c.id = d.client_id
  join public.enrolments e on e.client_id = d.client_id and e.status in ('trial', 'active', 'paused')
$$;
grant execute on function public.coach_roster() to authenticated;
revoke execute on function public.coach_roster() from anon, public;

update public.consent_notices set version = '1.0', body = regexp_replace(body, '^DRAFT — FOR LEGAL REVIEW\. NOT FOR USE WITH REAL CLIENTS\.\s*', '') where version = '0.1-DRAFT';
