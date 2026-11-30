-- =====================================================================
-- THC Engine (Plate2Pulse engine) — core schema v0.1
-- Programs (niches) sit "over the top" of one shared engine.
-- Every personal-data table has RLS. Coach approval gates all plans.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Enums ----------
create type public.app_role as enum ('client', 'coach', 'admin');
create type public.enrolment_status as enum ('trial', 'active', 'paused', 'completed', 'withdrawn');
create type public.plan_status as enum ('draft', 'approved', 'published', 'archived');
create type public.clearance_status as enum ('not_required', 'required', 'cleared');
create type public.sex_at_birth as enum ('female', 'male');
create type public.meal_slot as enum ('on_waking', 'breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner', 'before_bed', 'pre_workout', 'post_workout');
create type public.consent_method as enum ('in_app', 'signed_form_recorded_by_staff');
create type public.data_request_kind as enum ('access', 'correction', 'erasure', 'withdraw_consent', 'grievance', 'nominate');
create type public.request_status as enum ('open', 'in_progress', 'closed');

-- ---------- Reference sources (every number points here) ----------
create table public.sources (
  id text primary key,                          -- short key e.g. 'ICMR_NIN_2020'
  title text not null,
  publisher text,
  year int,
  url text,
  citation text not null,
  notes text,
  licence_status text not null default 'to_verify'   -- 'open', 'public_domain', 'to_verify', 'permission_obtained'
);

-- ---------- Programs (OTT niches) ----------
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  brand text,
  description text,
  event_label text,                             -- e.g. 'Wedding date'
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Staff and client-user profiles (1:1 with auth.users) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.app_role not null default 'client',
  full_name text,
  email text,
  phone text,
  credentials text,                             -- coach certification, shown for transparency
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Clients (may exist before they have a login) ----------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  whatsapp text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  erased_at timestamptz                         -- set when erasure request completed
);

create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  program_id uuid not null references public.programs(id),
  coach_id uuid not null references public.profiles(id),
  status public.enrolment_status not null default 'trial',
  start_date date,
  event_date date,                              -- wedding / milestone date
  outfit_fitting_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index enrolments_one_open_per_program on public.enrolments(client_id, program_id)
  where status in ('trial', 'active', 'paused');

-- ---------- Consent (DPDP Act 2023 s.5–6) ----------
create table public.consent_notices (
  id uuid primary key default gen_random_uuid(),
  purpose text not null,                        -- 'coaching_core', 'health_disclosure', 'progress_photos', 'testimonial_use'
  version text not null,
  body text not null,
  published_at timestamptz not null default now(),
  unique (purpose, version)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  notice_id uuid not null references public.consent_notices(id),
  purpose text not null,
  method public.consent_method not null,
  evidence_ref text,                            -- e.g. signed form file id; required for staff-recorded consent
  recorded_by uuid references public.profiles(id),
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  constraint staff_consent_needs_evidence check (method = 'in_app' or evidence_ref is not null)
);

-- ---------- Intake (mirrors the GLR Client Info Sheet, sections 01–07) ----------
create table public.client_intake (
  client_id uuid primary key references public.clients(id) on delete cascade,
  age_years int check (age_years between 18 and 100),
  sex public.sex_at_birth,
  gender_text text,
  height_cm numeric(5,1) check (height_cm between 120 and 230),
  weight_kg numeric(5,1) check (weight_kg between 30 and 250),
  state text,
  country text default 'India',
  preferred_start date,
  weight_history text,
  occupation text,
  working_hours text,
  activity_level text check (activity_level in ('sedentary', 'moderate', 'heavy')),
  long_term_goal text,
  motivation_score int check (motivation_score between 1 and 10),
  motivators text,
  stress_level text check (stress_level in ('low', 'moderate', 'high', 'very_high')),
  stress_contributor text,
  water_l numeric(3,1),
  sleep_h numeric(3,1),
  alcohol text,
  smoking text,
  diet_pref text check (diet_pref in ('veg', 'egg', 'nonveg', 'vegan', 'jain', 'halal')),
  favourite_foods text,
  least_favourite_foods text,
  meals_per_day int,
  food_cravings text,
  previous_diets text,
  current_routine jsonb not null default '{}'::jsonb,   -- {slot: text}
  exercises_now boolean,
  exercise jsonb not null default '{}'::jsonb,          -- experience, days, place, time
  supplements jsonb not null default '{}'::jsonb,       -- using, open_to, fat_burners
  updated_at timestamptz not null default now()
);

-- ---------- Health disclosures (sections 08–09). Separate consent purpose.
-- Recorded for safety only. Not interpreted by the app. Visible to client
-- and assigned coach only (not to admin).
create table public.client_health_disclosures (
  client_id uuid primary key references public.clients(id) on delete cascade,
  periods_regular text,
  cycle_length_days int,
  bleeding_days int,
  flow text,
  cycle_symptoms text,
  painful_periods text,
  diagnosed text[] not null default '{}',
  diagnosed_other text,
  current_condition text,
  medication text,
  doctor_restrictions text,
  current_injury text,
  injury_history text,
  injury_recovered text,
  food_allergies text,
  lactose_intolerant text,
  gluten_intolerant text,
  updated_at timestamptz not null default now()
);

-- ---------- Safety screen (gate before any plan is published) ----------
create table public.safety_screens (
  client_id uuid primary key references public.clients(id) on delete cascade,
  confirmed_adult boolean not null,
  pregnant_or_breastfeeding text not null check (pregnant_or_breastfeeding in ('no', 'yes', 'possibly', 'prefer_not_to_say')),
  condition_under_treatment boolean not null,
  takes_prescribed_medication boolean not null,
  current_injury_or_pain boolean not null,
  eating_disorder_history text not null check (eating_disorder_history in ('no', 'yes', 'prefer_not_to_say')),
  recent_surgery_or_hospitalisation boolean not null,
  flags text[] not null default '{}',
  clearance public.clearance_status not null default 'not_required',
  clearance_evidence text,                      -- e.g. "Doctor's note dated …, file id …"
  cleared_by uuid references public.profiles(id),
  cleared_at timestamptz,
  screened_at timestamptz not null default now()
);

-- ---------- Measurements ----------
create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg numeric(5,1) check (weight_kg between 30 and 250),
  chest_cm numeric(5,1), waist_cm numeric(5,1), hips_cm numeric(5,1), thighs_cm numeric(5,1), arms_cm numeric(5,1),
  recorded_by uuid references auth.users(id) default auth.uid(),
  note text,
  created_at timestamptz not null default now()
);
create index on public.measurements(client_id, measured_on desc);

-- ---------- Nutrition targets set by coach ----------
create table public.targets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  effective_from date not null default current_date,
  kcal int not null,
  protein_g int not null,
  fat_g int,
  carb_g int,
  fibre_g int,
  water_l numeric(3,1),
  steps_per_day int,
  active_minutes_per_week int,
  basis jsonb not null,                          -- inputs, equations, PAL, deficit, source ids
  set_by uuid not null references public.profiles(id) default auth.uid(),
  reason text,
  created_at timestamptz not null default now()
);
create index on public.targets(client_id, effective_from desc);

-- ---------- Foods (per 100 g edible portion) ----------
create table public.foods (
  id text primary key,                           -- IFCT code (e.g. IA001) or USDA id (U…)
  name text not null,
  local_names text,
  food_group text,
  kcal numeric, protein_g numeric, fat_g numeric, carb_g numeric, fibre_g numeric,
  calcium_mg numeric, iron_mg numeric, magnesium_mg numeric, potassium_mg numeric, zinc_mg numeric,
  sodium_mg numeric, folate_ug numeric, vit_e_mg numeric, vit_b12_ug numeric,
  diet_tags text[] not null default '{}',        -- meat, fish, egg, dairy, honey, root, fungi, pork, alcohol
  source_id text not null references public.sources(id)
);
create index foods_name_idx on public.foods using gin (to_tsvector('simple', name || ' ' || coalesce(local_names, '')));

-- ---------- Recipes ----------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  meal_slots public.meal_slot[] not null default '{}',
  diet_tags text[] not null default '{}',        -- derived from ingredients on save
  prep_method text,
  servings int not null default 1 check (servings between 1 and 50),
  steps text[] not null default '{}',
  per_serving jsonb,                              -- computed nutrient totals per serving
  nutrition_score numeric,                        -- recipe-level score only, never for people
  score_method text,
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  food_id text not null references public.foods(id),
  grams numeric not null check (grams > 0 and grams <= 5000),
  note text,
  position int not null default 0
);
create index on public.recipe_ingredients(recipe_id);

-- ---------- Weekly plans (coach-approved only) ----------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  week_start date not null,
  status public.plan_status not null default 'draft',
  target_id uuid references public.targets(id),
  coach_note text,
  movement_note text,
  created_by uuid references public.profiles(id) default auth.uid(),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index plans_one_live_per_week on public.plans(client_id, week_start) where status in ('approved', 'published');

create table public.plan_meals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  day_index int not null check (day_index between 0 and 6),
  slot public.meal_slot not null,
  recipe_id uuid not null references public.recipes(id),
  servings numeric not null default 1 check (servings > 0 and servings <= 5),
  alternative_recipe_ids uuid[] not null default '{}',   -- real-life swaps the coach pre-approves
  note text
);
create index on public.plan_meals(plan_id);

-- ---------- Logs (everything the client does) ----------
create table public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  eaten_at timestamptz not null default now(),
  slot public.meal_slot,
  plan_meal_id uuid references public.plan_meals(id) on delete set null,
  recipe_id uuid references public.recipes(id),
  description text,
  servings numeric default 1,
  adherence text not null check (adherence in ('as_planned', 'swapped', 'skipped', 'extra', 'unplanned')),
  kcal_est numeric,
  kcal_basis text,                                -- 'recipe' | 'client_estimate' | 'unknown'
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.meal_logs(client_id, eaten_at desc);

create table public.activities (
  code text primary key,                          -- 2024 Adult Compendium code
  heading text not null,
  description text not null,                       -- as published
  display_name text not null,                      -- plain-language label in the app
  met numeric not null check (met > 0 and met < 25),
  category text not null,                          -- walk, run, cycle, yoga, strength, dance, sport, home, work, rest
  source_id text not null references public.sources(id),
  verified_against_source boolean not null default false,
  active boolean not null default true,
  sort int not null default 100
);

create table public.movement_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  performed_on date not null default current_date,
  activity_code text references public.activities(code),
  custom_activity text,
  minutes int check (minutes between 1 and 600),
  steps int check (steps between 0 and 100000),
  weight_kg_used numeric(5,1),
  met_used numeric,
  kcal_gross_est numeric,                          -- MET × kg × h (Compendium convention)
  kcal_net_est numeric,                            -- (MET − 1) × kg × h, above resting
  kcal_user numeric check (kcal_user between 0 and 5000),   -- user override, kept alongside estimate
  note text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  constraint activity_or_custom check (activity_code is not null or custom_activity is not null or steps is not null)
);
create index on public.movement_logs(client_id, performed_on desc);

create table public.daily_checkins (
  client_id uuid not null references public.clients(id) on delete cascade,
  day date not null default current_date,
  water_l numeric(3,1) check (water_l between 0 and 10),
  sleep_h numeric(3,1) check (sleep_h between 0 and 24),
  energy int check (energy between 1 and 5),
  hunger int check (hunger between 1 and 5),
  mood int check (mood between 1 and 5),
  note text,
  created_at timestamptz not null default now(),
  primary key (client_id, day)
);

create table public.pauses (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text not null check (reason in ('wedding_function', 'travel', 'illness', 'family', 'work', 'other')),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- ---------- Coach reviews (routine checks for every client) and notes ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  coach_id uuid not null references public.profiles(id) default auth.uid(),
  kind text not null check (kind in ('routine_weekly', 'triage', 'check_in_call')),
  summary text not null,
  created_at timestamptz not null default now()
);
create index on public.reviews(client_id, created_at desc);

-- ---------- Data principal requests (DPDP s.11–14) ----------
create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  kind public.data_request_kind not null,
  details text,
  status public.request_status not null default 'open',
  received_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text,
  handled_by uuid references public.profiles(id)
);

-- ---------- Audit log (DPDP Rule 6: logs retained ≥ 1 year) ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  table_name text not null,
  row_key text,
  action text not null,
  changed_columns text[],
  old_row jsonb,
  new_row jsonb
);
create index on public.audit_log(at desc);
create index on public.audit_log(table_name, row_key);
