-- =====================================================================
-- 0002: access helpers, safety rules, approval gates, audit, RLS
-- =====================================================================

-- ---------- Helpers (security definer, fixed search_path) ----------
create or replace function public.ist_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'admin' from public.profiles p where p.id = auth.uid() and p.active), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role in ('coach', 'admin') from public.profiles p where p.id = auth.uid() and p.active), false)
$$;

create or replace function public.is_coach_of(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrolments e join public.profiles p on p.id = e.coach_id
    where e.client_id = cid and e.coach_id = auth.uid() and p.active
      and e.status in ('trial', 'active', 'paused', 'completed'))
$$;

create or replace function public.is_self(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients c where c.id = cid and c.auth_user_id = auth.uid())
$$;

create or replace function public.can_read_client(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_self(cid) or public.is_coach_of(cid) or public.is_admin()
$$;

create or replace function public.created_by_me(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients c where c.id = cid and c.created_by = auth.uid())
$$;

create or replace function public.has_consent(cid uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.consents c where c.client_id = cid and c.purpose = p and c.withdrawn_at is null)
$$;

create or replace function public.latest_weight(cid uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select m.weight_kg from public.measurements m where m.client_id = cid and m.weight_kg is not null
      order by m.measured_on desc, m.created_at desc limit 1),
    (select i.weight_kg from public.client_intake i where i.client_id = cid))
$$;

-- ---------- New auth user -> profile (always 'client'; staff role set by admin only) ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, phone, role) values (new.id, new.email, new.phone, 'client')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.set_user_role(target uuid, new_role public.app_role, cred text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can change roles'; end if;
  if target = auth.uid() and new_role <> 'admin' then raise exception 'Admins cannot demote themselves'; end if;
  update public.profiles set role = new_role, credentials = coalesce(cred, credentials) where id = target;
end $$;

-- ---------- updated_at ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger t_upd before update on public.enrolments for each row execute function public.touch_updated_at();
create trigger t_upd before update on public.client_intake for each row execute function public.touch_updated_at();
create trigger t_upd before update on public.client_health_disclosures for each row execute function public.touch_updated_at();
create trigger t_upd before update on public.recipes for each row execute function public.touch_updated_at();
create trigger t_upd before update on public.plans for each row execute function public.touch_updated_at();

-- ---------- Safety screen: derive flags; any flag requires documented clearance ----------
create or replace function public.safety_screen_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f text[] := '{}';
begin
  if not new.confirmed_adult then
    raise exception 'Programme is for adults (18+) only';
  end if;
  if new.pregnant_or_breastfeeding <> 'no' then f := f || 'pregnancy_or_breastfeeding'; end if;
  if new.condition_under_treatment then f := f || 'condition_under_treatment'; end if;
  if new.takes_prescribed_medication then f := f || 'prescribed_medication'; end if;
  if new.current_injury_or_pain then f := f || 'injury_or_pain'; end if;
  if new.eating_disorder_history <> 'no' then f := f || 'eating_disorder_history'; end if;
  if new.recent_surgery_or_hospitalisation then f := f || 'recent_surgery_or_hospitalisation'; end if;

  if tg_op = 'UPDATE' and old.flags is distinct from f then
    -- answers changed: earlier clearance no longer applies
    new.clearance := 'not_required'; new.cleared_by := null; new.cleared_at := null; new.clearance_evidence := null;
  end if;
  new.flags := f;

  if cardinality(f) = 0 then
    new.clearance := 'not_required'; new.cleared_by := null; new.cleared_at := null;
  elsif new.clearance = 'cleared' then
    if new.clearance_evidence is null or length(trim(new.clearance_evidence)) < 10 then
      raise exception 'Clearance needs written evidence from a registered medical practitioner (describe the document)';
    end if;
    if not (public.is_coach_of(new.client_id) or public.is_admin()) then raise exception 'Only the coach or admin can record clearance'; end if;
    if tg_op = 'INSERT' or old.clearance <> 'cleared' then
      new.cleared_by := auth.uid(); new.cleared_at := now();
    end if;
  else
    new.clearance := 'required';
  end if;
  new.screened_at := case when tg_op = 'INSERT' or new.flags is distinct from old.flags then now() else old.screened_at end;
  return new;
end $$;
create trigger t_safety before insert or update on public.safety_screens
  for each row execute function public.safety_screen_rules();

-- ---------- Targets: hard safety limits ----------
-- Floors: 1200 kcal/d women, 1500 kcal/d men (lower bounds of the
-- 2013 AHA/ACC/TOS low-calorie diet ranges). Deficit ≤ 750 kcal/d (same
-- guideline). Protein ≥ ICMR-NIN 2020 RDA 0.83 g/kg/d.
create or replace function public.target_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.sex_at_birth; w numeric; floor_kcal int; deficit numeric; tdee numeric;
begin
  if not (public.is_coach_of(new.client_id) or public.is_admin()) then raise exception 'Only the assigned coach can set targets'; end if;
  select i.sex into s from public.client_intake i where i.client_id = new.client_id;
  w := public.latest_weight(new.client_id);
  if s is null or w is null then raise exception 'Intake (sex at birth, weight) is required before targets'; end if;

  floor_kcal := case when s = 'female' then 1200 else 1500 end;
  if new.kcal < floor_kcal then
    raise exception 'Energy target % kcal is below the safety floor of % kcal/day', new.kcal, floor_kcal;
  end if;
  if new.kcal > 4500 then raise exception 'Energy target is outside the supported range'; end if;
  if new.protein_g < ceil(0.83 * w) then
    raise exception 'Protein target % g is below the ICMR-NIN 2020 RDA of % g (0.83 g/kg)', new.protein_g, ceil(0.83 * w);
  end if;

  tdee := nullif(new.basis->>'tdee_kcal', '')::numeric;
  if tdee is null then raise exception 'Target basis must include the estimated energy requirement (tdee_kcal)'; end if;
  deficit := tdee - new.kcal;
  if deficit > 750 then
    raise exception 'Deficit of % kcal/day exceeds the 750 kcal/day limit', round(deficit);
  end if;
  new.basis := new.basis || jsonb_build_object('checked_floor_kcal', floor_kcal, 'checked_weight_kg', w,
    'checked_deficit_kcal', round(deficit), 'rules_version', 'safety-v1');
  new.set_by := auth.uid();
  return new;
end $$;
create trigger t_targets before insert or update on public.targets
  for each row execute function public.target_rules();

-- ---------- Recipes: compute nutrients; approved recipes are frozen ----------
-- Nutrition score (recipe only): mean of %DV per 100 kcal for 10 nutrients,
-- each capped at 100 — nutrient-density method; DVs = US FDA Daily Values
-- (21 CFR 101.9). Method documented in sources as 'SCORE_METHOD_V1'.
create or replace function public.compute_recipe(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; sv int; tot jsonb; kcal numeric; score numeric; tags text[];
begin
  select servings into sv from public.recipes where id = rid;
  select
    coalesce(sum(f.kcal * ri.grams / 100), 0) as kcal,
    coalesce(sum(f.protein_g * ri.grams / 100), 0) as p,
    coalesce(sum(f.fat_g * ri.grams / 100), 0) as fat,
    coalesce(sum(f.carb_g * ri.grams / 100), 0) as cho,
    coalesce(sum(f.fibre_g * ri.grams / 100), 0) as fib,
    coalesce(sum(f.calcium_mg * ri.grams / 100), 0) as ca,
    coalesce(sum(f.iron_mg * ri.grams / 100), 0) as fe,
    coalesce(sum(f.magnesium_mg * ri.grams / 100), 0) as mg,
    coalesce(sum(f.potassium_mg * ri.grams / 100), 0) as k,
    coalesce(sum(f.zinc_mg * ri.grams / 100), 0) as zn,
    coalesce(sum(f.sodium_mg * ri.grams / 100), 0) as na,
    coalesce(sum(f.folate_ug * ri.grams / 100), 0) as fol,
    coalesce(sum(f.vit_e_mg * ri.grams / 100), 0) as ve,
    coalesce(sum(f.vit_b12_ug * ri.grams / 100), 0) as b12,
    coalesce(sum(ri.grams), 0) as grams,
    array_agg(distinct f.source_id) filter (where f.source_id is not null) as srcs
  into r
  from public.recipe_ingredients ri join public.foods f on f.id = ri.food_id
  where ri.recipe_id = rid;

  select coalesce(array_agg(distinct t), '{}') into tags
  from public.recipe_ingredients ri join public.foods f on f.id = ri.food_id, unnest(f.diet_tags) t
  where ri.recipe_id = rid;

  kcal := r.kcal;
  tot := jsonb_build_object(
    'kcal', round(r.kcal / sv, 1), 'protein_g', round(r.p / sv, 1), 'fat_g', round(r.fat / sv, 1),
    'carb_g', round(r.cho / sv, 1), 'fibre_g', round(r.fib / sv, 1), 'calcium_mg', round(r.ca / sv, 1),
    'iron_mg', round(r.fe / sv, 2), 'magnesium_mg', round(r.mg / sv, 1), 'potassium_mg', round(r.k / sv, 1),
    'zinc_mg', round(r.zn / sv, 2), 'sodium_mg', round(r.na / sv, 1), 'folate_ug', round(r.fol / sv, 1),
    'vit_e_mg', round(r.ve / sv, 2), 'vit_b12_ug', round(r.b12 / sv, 2), 'grams', round(r.grams / sv),
    'sources', to_jsonb(coalesce(r.srcs, '{}')));

  if kcal > 0 then
    score := round((
      least(100, r.p   / 50   * 100 / kcal * 100) + least(100, r.fe  / 18   * 100 / kcal * 100) +
      least(100, r.ca  / 1300 * 100 / kcal * 100) + least(100, r.mg  / 420  * 100 / kcal * 100) +
      least(100, r.k   / 4700 * 100 / kcal * 100) + least(100, r.zn  / 11   * 100 / kcal * 100) +
      least(100, r.b12 / 2.4  * 100 / kcal * 100) + least(100, r.fol / 400  * 100 / kcal * 100) +
      least(100, r.ve  / 15   * 100 / kcal * 100) + least(100, r.fib / 28   * 100 / kcal * 100)
    ) / 10, 1);
  end if;

  update public.recipes set per_serving = tot, nutrition_score = score, score_method = 'SCORE_METHOD_V1', diet_tags = tags
  where id = rid;
end $$;

create or replace function public.recipe_ingredient_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st text; rid uuid := coalesce(new.recipe_id, old.recipe_id);
begin
  if not public.is_staff() then raise exception 'Only coaches can edit recipes'; end if;
  select status into st from public.recipes where id = rid;
  if st <> 'draft' then raise exception 'Approved recipes cannot be changed. Duplicate it to make a new version.'; end if;
  return coalesce(new, old);
end $$;
create trigger t_ri_rules before insert or update or delete on public.recipe_ingredients
  for each row execute function public.recipe_ingredient_rules();

create or replace function public.recipe_ingredient_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform public.compute_recipe(coalesce(new.recipe_id, old.recipe_id)); return null; end $$;
create trigger t_ri_after after insert or update or delete on public.recipe_ingredients
  for each row execute function public.recipe_ingredient_after();

create or replace function public.recipe_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'approved' and
     (new.name, new.servings, new.steps, new.prep_method) is distinct from (old.name, old.servings, old.steps, old.prep_method) then
    raise exception 'Approved recipes cannot be changed. Duplicate it to make a new version.';
  end if;
  if tg_op = 'UPDATE' and old.status = 'approved' and new.status = 'draft' then
    raise exception 'Approved recipes cannot return to draft. Duplicate it instead.';
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    select count(*) into n from public.recipe_ingredients where recipe_id = new.id;
    if n = 0 then raise exception 'A recipe needs ingredients before approval'; end if;
    if new.per_serving is null then raise exception 'Nutrients not computed yet'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  return new;
end $$;
create trigger t_recipe_rules before insert or update on public.recipes
  for each row execute function public.recipe_rules();

create or replace function public.recipe_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.servings <> new.servings then perform public.compute_recipe(new.id); end if;
  return null;
end $$;
create trigger t_recipe_after after update of servings on public.recipes
  for each row execute function public.recipe_after();

-- ---------- Plans: draft -> approved -> published (coach only) ----------
create or replace function public.plan_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int; bad int; clr public.clearance_status;
begin
  if not (public.is_coach_of(new.client_id) or public.is_admin()) then raise exception 'Only the assigned coach can manage plans'; end if;
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then raise exception 'New plans start as draft'; end if;
    new.created_by := auth.uid(); new.approved_by := null; new.approved_at := null; new.published_at := null;
    return new;
  end if;

  if old.status = new.status then
    if old.status <> 'draft' and (new.target_id, new.week_start, new.coach_note, new.movement_note)
       is distinct from (old.target_id, old.week_start, old.coach_note, old.movement_note) then
      raise exception 'Only draft plans can be edited';
    end if;
    return new;
  end if;

  if old.status = 'draft' and new.status = 'approved' then
    select count(*) into n from public.plan_meals where plan_id = new.id;
    if n = 0 then raise exception 'Add meals before approving'; end if;
    select count(*) into bad from public.plan_meals pm join public.recipes r on r.id = pm.recipe_id
      where pm.plan_id = new.id and r.status <> 'approved';
    if bad > 0 then raise exception '% meal(s) use recipes that are not approved', bad; end if;
    if new.target_id is null or not exists (select 1 from public.targets t where t.id = new.target_id and t.client_id = new.client_id) then
      raise exception 'Link the plan to this client''s current targets';
    end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  elsif old.status = 'approved' and new.status = 'draft' then
    new.approved_by := null; new.approved_at := null;
  elsif old.status = 'approved' and new.status = 'published' then
    select s.clearance into clr from public.safety_screens s where s.client_id = new.client_id;
    if clr is null then raise exception 'Safety screen not completed'; end if;
    if clr = 'required' then raise exception 'Safety screen needs documented medical clearance before publishing'; end if;
    if not public.has_consent(new.client_id, 'coaching_core') then raise exception 'Client consent for coaching is missing or withdrawn'; end if;
    new.published_at := now();
  elsif old.status in ('approved', 'published') and new.status = 'archived' then
    null;
  else
    raise exception 'Plan cannot move from % to %', old.status, new.status;
  end if;
  return new;
end $$;
create trigger t_plan_rules before insert or update on public.plans
  for each row execute function public.plan_rules();

create or replace function public.plan_meal_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st public.plan_status; cid uuid; pid uuid := coalesce(new.plan_id, old.plan_id);
begin
  select status, client_id into st, cid from public.plans where id = pid;
  if not (public.is_coach_of(cid) or public.is_admin()) then raise exception 'Only the assigned coach can edit plans'; end if;
  if st <> 'draft' then raise exception 'Only draft plans can be edited'; end if;
  return coalesce(new, old);
end $$;
create trigger t_plan_meal_rules before insert or update or delete on public.plan_meals
  for each row execute function public.plan_meal_rules();

-- ---------- Movement: energy estimate (2024 Adult Compendium convention) ----------
-- gross kcal = MET × body mass (kg) × duration (h); net = (MET − 1) × kg × h.
-- Steps without duration are stored without an energy estimate.
create or replace function public.movement_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m numeric; w numeric;
begin
  w := public.latest_weight(new.client_id);
  new.weight_kg_used := w;
  if new.activity_code is not null then
    select a.met into m from public.activities a where a.code = new.activity_code;
    new.met_used := m;
  else
    new.met_used := null;
  end if;
  if m is not null and w is not null and new.minutes is not null then
    new.kcal_gross_est := round(m * w * new.minutes / 60.0);
    new.kcal_net_est := round(greatest(m - 1, 0) * w * new.minutes / 60.0);
  else
    new.kcal_gross_est := null; new.kcal_net_est := null;
  end if;
  return new;
end $$;
create trigger t_movement before insert or update on public.movement_logs
  for each row execute function public.movement_rules();

-- ---------- Meal log: energy from recipe when available ----------
create or replace function public.meal_log_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k numeric;
begin
  if new.recipe_id is not null and new.adherence <> 'skipped' then
    select (r.per_serving->>'kcal')::numeric into k from public.recipes r where r.id = new.recipe_id;
    if k is not null then new.kcal_est := round(k * coalesce(new.servings, 1)); new.kcal_basis := 'recipe'; end if;
  elsif new.adherence = 'skipped' then
    new.kcal_est := 0; new.kcal_basis := 'skipped';
  elsif new.kcal_est is not null then
    new.kcal_basis := 'client_estimate';
  else
    new.kcal_basis := 'unknown';
  end if;
  return new;
end $$;
create trigger t_meal_log before insert or update on public.meal_logs
  for each row execute function public.meal_log_rules();

-- ---------- Consent integrity ----------
create or replace function public.consent_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.method = 'in_app' and not public.is_self(new.client_id) then
      raise exception 'In-app consent can only be given by the client';
    end if;
    if new.method = 'signed_form_recorded_by_staff' and not (public.is_coach_of(new.client_id) or public.is_admin()) then
      raise exception 'Only the coach or admin can record signed-form consent';
    end if;
    select n.purpose into new.purpose from public.consent_notices n where n.id = new.notice_id;
    new.recorded_by := auth.uid(); new.granted_at := now(); new.withdrawn_at := null;
  else
    if (new.client_id, new.notice_id, new.purpose, new.method, new.evidence_ref, new.granted_at)
       is distinct from (old.client_id, old.notice_id, old.purpose, old.method, old.evidence_ref, old.granted_at) then
      raise exception 'Consent records cannot be altered; only withdrawn';
    end if;
    if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
      raise exception 'Withdrawal is final; record a new consent instead';
    end if;
  end if;
  return new;
end $$;
create trigger t_consent before insert or update on public.consents
  for each row execute function public.consent_rules();

-- ---------- Audit ----------
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        cols text[]; full_rows boolean := tg_argv[0] = 'full';
begin
  if tg_op = 'UPDATE' then
    cols := array(select e.key from jsonb_each(n) e where e.key <> 'updated_at' and (n -> e.key) is distinct from (o -> e.key));
  else
    cols := array(select jsonb_object_keys(coalesce(n, o)));
  end if;
  if tg_op = 'UPDATE' and cardinality(cols) = 0 then return null; end if;
  insert into public.audit_log(actor, table_name, row_key, action, changed_columns, old_row, new_row)
  values (auth.uid(), tg_table_name, coalesce(n->>'id', o->>'id', n->>'client_id', o->>'client_id'), lower(tg_op), cols,
          case when full_rows then o end, case when full_rows then n end);
  return null;
end $$;

-- full rows: coach decisions and consent; column names only: personal data
create trigger t_audit after insert or update or delete on public.targets for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.plans for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.plan_meals for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.recipes for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.consents for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.enrolments for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.profiles for each row execute function public.audit_row('full');
create trigger t_audit after insert or update or delete on public.clients for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.client_intake for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.client_health_disclosures for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.safety_screens for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.measurements for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.meal_logs for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.movement_logs for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.daily_checkins for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.pauses for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.reviews for each row execute function public.audit_row('names');
create trigger t_audit after insert or update or delete on public.data_requests for each row execute function public.audit_row('names');

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.sources enable row level security;
alter table public.programs enable row level security;
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.enrolments enable row level security;
alter table public.consent_notices enable row level security;
alter table public.consents enable row level security;
alter table public.client_intake enable row level security;
alter table public.client_health_disclosures enable row level security;
alter table public.safety_screens enable row level security;
alter table public.measurements enable row level security;
alter table public.targets enable row level security;
alter table public.foods enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.plans enable row level security;
alter table public.plan_meals enable row level security;
alter table public.meal_logs enable row level security;
alter table public.activities enable row level security;
alter table public.movement_logs enable row level security;
alter table public.daily_checkins enable row level security;
alter table public.pauses enable row level security;
alter table public.reviews enable row level security;
alter table public.data_requests enable row level security;
alter table public.audit_log enable row level security;

-- Reference data: any signed-in user reads; only admin writes
create policy read_ref on public.sources for select to authenticated using (true);
create policy admin_ref on public.sources for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy read_ref on public.programs for select to authenticated using (true);
create policy admin_ref on public.programs for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy read_ref on public.consent_notices for select to authenticated using (true);
create policy admin_ref on public.consent_notices for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy read_ref on public.foods for select to authenticated using (true);
create policy admin_ref on public.foods for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy read_ref on public.activities for select to authenticated using (true);
create policy admin_ref on public.activities for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Profiles: self, staff see staff; admin sees all. Role changes only via set_user_role().
create policy prof_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()) or (role in ('coach', 'admin') and (select public.is_staff())));
create policy prof_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone) on public.profiles to authenticated;

-- Clients
create policy cl_read on public.clients for select to authenticated using ((select public.can_read_client(id)));
create policy cl_insert on public.clients for insert to authenticated with check ((select public.is_staff()) and created_by = (select auth.uid()));
create policy cl_update on public.clients for update to authenticated
  using ((select public.is_coach_of(id)) or (select public.is_admin())) with check ((select public.is_coach_of(id)) or (select public.is_admin()));
-- a staff member who just created a client must be able to read it before the enrolment exists
create policy cl_read_creator on public.clients for select to authenticated using (created_by = (select auth.uid()) and (select public.is_staff()));

-- Enrolments: admin assigns; coach can enrol a client they created to themselves
create policy en_read on public.enrolments for select to authenticated using ((select public.can_read_client(client_id)));
create policy en_insert on public.enrolments for insert to authenticated
  with check ((select public.is_admin()) or (coach_id = (select auth.uid()) and (select public.is_staff()) and (select public.created_by_me(client_id))));
create policy en_update on public.enrolments for update to authenticated
  using ((select public.is_admin()) or coach_id = (select auth.uid())) with check ((select public.is_admin()) or coach_id = (select auth.uid()));

-- Consents: read by client/coach/admin; inserts validated by trigger; withdrawal by client or staff
create policy co_read on public.consents for select to authenticated using ((select public.can_read_client(client_id)));
create policy co_insert on public.consents for insert to authenticated with check ((select public.can_read_client(client_id)));
create policy co_update on public.consents for update to authenticated using ((select public.can_read_client(client_id))) with check ((select public.can_read_client(client_id)));

-- Generic client-owned tables: client and coach read/write; admin reads
create policy in_rw on public.client_intake for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));
create policy ss_rw on public.safety_screens for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)) or (select public.is_admin()));
create policy me_rw on public.measurements for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));
create policy ml_rw on public.meal_logs for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));
create policy mv_rw on public.movement_logs for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));
create policy dc_rw on public.daily_checkins for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));
create policy pa_rw on public.pauses for all to authenticated
  using ((select public.can_read_client(client_id))) with check ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)));

-- Health disclosures: client + assigned coach only (no admin read), and only with consent
create policy hd_rw on public.client_health_disclosures for all to authenticated
  using ((select public.is_self(client_id)) or (select public.is_coach_of(client_id)))
  with check (((select public.is_self(client_id)) or (select public.is_coach_of(client_id))) and (select public.has_consent(client_id, 'health_disclosure')));

-- Targets: everyone with access reads; coach writes (trigger enforces limits)
create policy tg_read on public.targets for select to authenticated using ((select public.can_read_client(client_id)));
create policy tg_write on public.targets for insert to authenticated with check ((select public.is_coach_of(client_id)) or (select public.is_admin()));

-- Recipes: staff see all; clients see approved recipes only
create policy rc_read on public.recipes for select to authenticated using (status = 'approved' or (select public.is_staff()));
create policy rc_write on public.recipes for insert to authenticated with check ((select public.is_staff()));
create policy rc_update on public.recipes for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy rc_delete on public.recipes for delete to authenticated using ((select public.is_staff()) and status = 'draft');
create policy ri_read on public.recipe_ingredients for select to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_id and (r.status = 'approved' or (select public.is_staff()))));
create policy ri_write on public.recipe_ingredients for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

-- Plans: client sees published only; coach sees all their clients' plans
create policy pl_read on public.plans for select to authenticated
  using ((select public.is_coach_of(client_id)) or (select public.is_admin()) or ((select public.is_self(client_id)) and status = 'published'));
create policy pl_write on public.plans for insert to authenticated with check ((select public.is_coach_of(client_id)) or (select public.is_admin()));
create policy pl_update on public.plans for update to authenticated
  using ((select public.is_coach_of(client_id)) or (select public.is_admin())) with check ((select public.is_coach_of(client_id)) or (select public.is_admin()));
create policy pl_delete on public.plans for delete to authenticated using (status = 'draft' and (select public.is_coach_of(client_id)));
create policy pm_read on public.plan_meals for select to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and
    ((select public.is_coach_of(p.client_id)) or (select public.is_admin()) or ((select public.is_self(p.client_id)) and p.status = 'published'))));
create policy pm_write on public.plan_meals for all to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and (select public.is_coach_of(p.client_id))))
  with check (exists (select 1 from public.plans p where p.id = plan_id and (select public.is_coach_of(p.client_id))));

-- Reviews: coach writes; client can read their own reviews
create policy rv_read on public.reviews for select to authenticated using ((select public.can_read_client(client_id)));
create policy rv_write on public.reviews for insert to authenticated with check ((select public.is_coach_of(client_id)) and coach_id = (select auth.uid()));

-- Data requests: client raises; staff handles
create policy dr_read on public.data_requests for select to authenticated using ((select public.can_read_client(client_id)));
create policy dr_insert on public.data_requests for insert to authenticated with check ((select public.can_read_client(client_id)));
create policy dr_update on public.data_requests for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Audit log: admin read only; no one writes directly
create policy au_read on public.audit_log for select to authenticated using ((select public.is_admin()));

-- No anonymous access anywhere
revoke all on all tables in schema public from anon;
