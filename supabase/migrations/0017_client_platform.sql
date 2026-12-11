-- 0017: client platform — self sign-up, workout plans, itemised (photo) meal logs, messages,
-- community (leaderboard, wins, city events) and marketplace.
-- Requires 0017a: alter type public.meal_slot add value if not exists 'travel';
-- Also adds source SLEEP_AASM_2015 (inserted separately).

-- ---------- Itemised meal logs (photo or manual), recomputed from the food database ----------
alter table public.meal_logs add column if not exists items jsonb;
alter table public.meal_logs add column if not exists protein_est numeric;
alter table public.meal_logs add column if not exists source text check (source in ('plan', 'photo', 'manual', 'recipe'));

create or replace function public.meal_log_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k numeric; p numeric; it jsonb; out_items jsonb := '[]'::jsonb; tk numeric := 0; tp numeric := 0; g numeric;
  fid text; fname text; fk numeric; fp numeric; fsrc text;
begin
  if new.recipe_id is not null and new.adherence <> 'skipped' then
    select (r.per_serving->>'kcal')::numeric, (r.per_serving->>'protein_g')::numeric into k, p from public.recipes r where r.id = new.recipe_id;
    if k is not null then
      new.kcal_est := round(k * coalesce(new.servings, 1)); new.protein_est := round(coalesce(p, 0) * coalesce(new.servings, 1), 1); new.kcal_basis := 'recipe';
    end if;
  elsif new.adherence = 'skipped' then
    new.kcal_est := 0; new.protein_est := 0; new.kcal_basis := 'skipped'; new.items := null;
  elsif new.items is not null and jsonb_typeof(new.items) = 'array' and jsonb_array_length(new.items) > 0 then
    if jsonb_array_length(new.items) > 30 then raise exception 'Too many items in one meal'; end if;
    for it in select * from jsonb_array_elements(new.items) loop
      g := nullif(it->>'grams', '')::numeric;
      if g is not null and (g <= 0 or g > 3000) then raise exception 'Item weight must be between 1 and 3000 g'; end if;
      fid := null; fname := null; fk := null; fp := null; fsrc := null;
      if nullif(it->>'food_id', '') is not null then
        select fo.id, fo.name, fo.kcal, fo.protein_g, fo.source_id into fid, fname, fk, fp, fsrc from public.foods fo where fo.id = it->>'food_id';
      end if;
      if fid is not null and g is not null and fk is not null then
        out_items := out_items || jsonb_build_object('food_id', fid, 'name', left(coalesce(it->>'name', fname), 120), 'grams', g,
          'kcal', round(fk * g / 100), 'protein_g', round(coalesce(fp, 0) * g / 100, 1), 'source', fsrc, 'ai', coalesce((it->>'ai')::boolean, false));
        tk := tk + fk * g / 100; tp := tp + coalesce(fp, 0) * g / 100;
      else
        k := least(greatest(coalesce(nullif(it->>'kcal', '')::numeric, 0), 0), 3000);
        out_items := out_items || jsonb_build_object('name', left(coalesce(it->>'name', 'Item'), 120), 'grams', g, 'kcal', round(k), 'protein_g', null, 'source', 'client_estimate', 'ai', coalesce((it->>'ai')::boolean, false));
        tk := tk + k;
      end if;
    end loop;
    new.items := out_items; new.kcal_est := round(tk); new.protein_est := round(tp, 1); new.kcal_basis := 'itemised';
  elsif new.kcal_est is not null then
    new.kcal_basis := 'client_estimate';
  else
    new.kcal_basis := 'unknown';
  end if;
  return new;
end $$;
revoke execute on function public.meal_log_rules() from anon, authenticated, public;

-- ---------- Enrolment source ----------
alter table public.enrolments add column if not exists source text not null default 'coach' check (source in ('coach', 'self_signup'));

-- ---------- Workout plan (per day, inside the weekly plan) ----------
create table if not exists public.plan_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  day_index int not null check (day_index between 0 and 6),
  activity_code text references public.activities(code),
  title text not null check (length(title) between 1 and 120),
  minutes int check (minutes between 1 and 300),
  intensity text check (intensity in ('easy', 'moderate', 'hard')),
  details text check (length(details) <= 2000),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists plan_sessions_plan on public.plan_sessions(plan_id, day_index);
alter table public.plan_sessions enable row level security;
create policy ps_read on public.plan_sessions for select to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and
    ((select public.is_coach_of(p.client_id)) or (select public.is_admin()) or ((select public.is_self(p.client_id)) and p.status = 'published'))));
create policy ps_write on public.plan_sessions for all to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_id and (select public.is_coach_of(p.client_id))))
  with check (exists (select 1 from public.plans p where p.id = plan_id and (select public.is_coach_of(p.client_id))));
create trigger t_plan_session_rules before insert or update or delete on public.plan_sessions for each row execute function public.plan_meal_rules();
create trigger t_audit after insert or update or delete on public.plan_sessions for each row execute function public.audit_row('full');
alter table public.movement_logs add column if not exists plan_session_id uuid references public.plan_sessions(id) on delete set null;

-- ---------- Messages between coach and client ----------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  sender uuid references auth.users(id) default auth.uid(),
  from_staff boolean not null default false,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists messages_client on public.messages(client_id, created_at desc);
alter table public.messages enable row level security;
create policy msg_read on public.messages for select to authenticated using ((select public.can_read_client(client_id)));
create policy msg_insert on public.messages for insert to authenticated with check ((select public.can_read_client(client_id)));
create policy msg_update on public.messages for update to authenticated using ((select public.can_read_client(client_id))) with check ((select public.can_read_client(client_id)));
create or replace function public.message_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_system() then return new; end if;
  if tg_op = 'INSERT' then
    new.sender := auth.uid(); new.from_staff := public.is_staff(); new.created_at := now(); new.read_at := null;
    if not new.from_staff and not public.is_self(new.client_id) then raise exception 'Not allowed'; end if;
  else
    if (new.client_id, new.sender, new.from_staff, new.body, new.created_at) is distinct from (old.client_id, old.sender, old.from_staff, old.body, old.created_at) then
      raise exception 'Messages cannot be edited';
    end if;
    if old.from_staff and not public.is_self(new.client_id) then raise exception 'Only the recipient can mark a message read'; end if;
    if not old.from_staff and not public.is_staff() then raise exception 'Only the recipient can mark a message read'; end if;
  end if;
  return new;
end $$;
revoke execute on function public.message_rules() from anon, authenticated, public;
create trigger t_message before insert or update on public.messages for each row execute function public.message_rules();
create trigger t_audit after insert or update or delete on public.messages for each row execute function public.audit_row('names');

-- ---------- Self sign-up ----------
create table if not exists public.signup_attempts (ip_hash text not null, at timestamptz not null default now());
create index if not exists signup_attempts_ip on public.signup_attempts(ip_hash, at desc);
alter table public.signup_attempts enable row level security;   -- service role only

create or replace function public.complete_signup(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); em text; cid uuid; prog uuid; coach uuid; core uuid; hn uuid; w numeric;
  base_intake jsonb := jsonb_build_object('current_routine', '{}'::jsonb, 'exercise', '{}'::jsonb, 'supplements', '{}'::jsonb, 'updated_at', now());
  m jsonb := coalesce(p->'measure', '{}'::jsonb);
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.clients where auth_user_id = uid) then raise exception 'This account is already registered'; end if;
  if exists (select 1 from public.profiles where id = uid and role <> 'client') then raise exception 'Staff accounts cannot register as clients'; end if;
  select email into em from auth.users where id = uid;
  if coalesce(trim(p->>'full_name'), '') = '' then raise exception 'Name is required'; end if;
  if not coalesce((p->>'consent_core')::boolean, false) then raise exception 'Consent is required to register'; end if;
  if coalesce((p->'intake'->>'age_years')::int, 0) < 18 then raise exception 'The programme is for adults (18+) only'; end if;

  select id into prog from public.programs where id = (p->>'program_id')::uuid and active;
  if prog is null then select id into prog from public.programs where active order by name limit 1; end if;
  select pr.id into coach from public.profiles pr
    where pr.role = 'coach' and pr.active
    order by (select count(*) from public.enrolments e where e.coach_id = pr.id and e.status in ('trial', 'active', 'paused')), pr.created_at limit 1;
  if coach is null then select id into coach from public.profiles where role = 'admin' and active order by created_at limit 1; end if;
  if coach is null then raise exception 'No coach is available. Try again later.'; end if;
  select id into core from public.consent_notices where purpose = 'coaching_core' order by published_at desc limit 1;

  insert into public.clients (full_name, email, phone, whatsapp, auth_user_id, created_by)
  values (left(trim(p->>'full_name'), 120), em, nullif(p->>'phone', ''), nullif(p->>'whatsapp', ''), uid, uid) returning id into cid;
  update public.profiles set full_name = left(trim(p->>'full_name'), 120) where id = uid;

  insert into public.consents (client_id, notice_id, purpose, method) values (cid, core, 'coaching_core', 'in_app');

  insert into public.enrolments (client_id, program_id, coach_id, status, start_date, event_date, outfit_fitting_date, goal_weight_kg, source)
  values (cid, prog, coach, 'trial', coalesce(nullif(p->'intake'->>'preferred_start', '')::date, public.ist_today()),
    nullif(p->>'event_date', '')::date, nullif(p->>'fitting_date', '')::date, nullif(p->>'goal_weight_kg', '')::numeric, 'self_signup');

  insert into public.client_intake select * from jsonb_populate_record(null::public.client_intake, base_intake || coalesce(p->'intake', '{}'::jsonb) || jsonb_build_object('client_id', cid));

  w := nullif(p->'intake'->>'weight_kg', '')::numeric;
  insert into public.measurements (client_id, measured_on, weight_kg, chest_cm, waist_cm, hips_cm, thighs_cm, arms_cm, note, recorded_by)
  values (cid, public.ist_today(), w, nullif(m->>'chest_cm', '')::numeric, nullif(m->>'waist_cm', '')::numeric, nullif(m->>'hips_cm', '')::numeric,
    nullif(m->>'thighs_cm', '')::numeric, nullif(m->>'arms_cm', '')::numeric, 'Sign-up', uid);

  insert into public.safety_screens (client_id, confirmed_adult, pregnant_or_breastfeeding, condition_under_treatment, takes_prescribed_medication,
    current_injury_or_pain, eating_disorder_history, recent_surgery_or_hospitalisation)
  select cid, coalesce((s->>'confirmed_adult')::boolean, false), coalesce(s->>'pregnant_or_breastfeeding', 'prefer_not_to_say'),
    coalesce((s->>'condition_under_treatment')::boolean, false), coalesce((s->>'takes_prescribed_medication')::boolean, false),
    coalesce((s->>'current_injury_or_pain')::boolean, false), coalesce(s->>'eating_disorder_history', 'prefer_not_to_say'),
    coalesce((s->>'recent_surgery_or_hospitalisation')::boolean, false)
  from (select coalesce(p->'safety', '{}'::jsonb) s) x;

  if coalesce((p->>'consent_health')::boolean, false) and p ? 'health' then
    select id into hn from public.consent_notices where purpose = 'health_disclosure' order by published_at desc limit 1;
    insert into public.consents (client_id, notice_id, purpose, method) values (cid, hn, 'health_disclosure', 'in_app');
    insert into public.client_health_disclosures select * from jsonb_populate_record(null::public.client_health_disclosures,
      jsonb_build_object('diagnosed', '{}'::text[], 'updated_at', now()) || (p->'health') || jsonb_build_object('client_id', cid));
  end if;

  return cid;
end $$;
grant execute on function public.complete_signup(jsonb) to authenticated;
revoke execute on function public.complete_signup(jsonb) from anon, public;

-- ---------- Community ----------
insert into public.consent_notices (purpose, version, body) values ('community', '1.0',
'Community participation (optional)
If you join, other members of the programme can see: the display name you choose (not your real name unless you use it), your city, and the progress points you choose to show on the leaderboard: logging streak, meals on plan and active minutes. Your weight, measurements, photos and health information are never shown.
You can post wins and join or create activities in your city. Meet only in public places. Do not share phone numbers, addresses or health details in posts. Posts that break these rules are removed and can be reported.
You can leave at any time from Community → Settings. Leaving removes your display name, posts and RSVPs immediately.')
on conflict do nothing;

create table if not exists public.community_profiles (
  client_id uuid primary key references public.clients(id) on delete cascade,
  alias text not null unique check (alias ~ '^[A-Za-z0-9 ._-]{3,24}$'),
  city text check (length(city) <= 60),
  show_on_leaderboard boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.community_profiles(client_id) on delete cascade,
  kind text not null default 'win' check (kind in ('win', 'tip', 'question')),
  body text not null check (length(body) between 1 and 600),
  city text,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  created_at timestamptz not null default now()
);
create table if not exists public.post_cheers (
  post_id uuid references public.community_posts(id) on delete cascade,
  client_id uuid references public.community_profiles(client_id) on delete cascade,
  primary key (post_id, client_id)
);
create table if not exists public.community_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.community_profiles(client_id) on delete cascade,
  city text not null check (length(city) between 2 and 60),
  title text not null check (length(title) between 3 and 80),
  details text check (length(details) <= 600),
  place text not null check (length(place) between 3 and 120),
  starts_at timestamptz not null,
  capacity int check (capacity between 2 and 200),
  status text not null default 'open' check (status in ('open', 'cancelled', 'hidden')),
  created_at timestamptz not null default now()
);
create table if not exists public.event_rsvps (
  event_id uuid references public.community_events(id) on delete cascade,
  client_id uuid references public.community_profiles(client_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, client_id)
);
create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.community_posts(id) on delete cascade,
  event_id uuid references public.community_events(id) on delete cascade,
  reporter uuid default auth.uid(),
  reason text not null check (length(reason) between 3 and 300),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now()
);

create or replace function public.my_member_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select cp.client_id from public.community_profiles cp join public.clients c on c.id = cp.client_id
  where c.auth_user_id = auth.uid() and c.erased_at is null and public.has_consent(c.id, 'community')
$$;
grant execute on function public.my_member_id() to authenticated;
revoke execute on function public.my_member_id() from anon, public;

alter table public.community_profiles enable row level security;
alter table public.community_posts enable row level security;
alter table public.post_cheers enable row level security;
alter table public.community_events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.community_reports enable row level security;

create policy cp_read on public.community_profiles for select to authenticated using ((select public.my_member_id()) is not null or (select public.is_staff()) or (select public.is_self(client_id)));
create policy cp_ins on public.community_profiles for insert to authenticated with check ((select public.is_self(client_id)) and (select public.has_consent(client_id, 'community')));
create policy cp_upd on public.community_profiles for update to authenticated using ((select public.is_self(client_id))) with check ((select public.is_self(client_id)));
create policy cp_del on public.community_profiles for delete to authenticated using ((select public.is_self(client_id)) or (select public.is_admin()));

create policy po_read on public.community_posts for select to authenticated using ((status = 'visible' and (select public.my_member_id()) is not null) or (select public.is_staff()) or client_id = (select public.my_member_id()));
create policy po_ins on public.community_posts for insert to authenticated with check (client_id = (select public.my_member_id()) and status = 'visible');
create policy po_upd on public.community_posts for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy po_del on public.community_posts for delete to authenticated using (client_id = (select public.my_member_id()) or (select public.is_admin()));

create policy ch_read on public.post_cheers for select to authenticated using ((select public.my_member_id()) is not null or (select public.is_staff()));
create policy ch_ins on public.post_cheers for insert to authenticated with check (client_id = (select public.my_member_id()));
create policy ch_del on public.post_cheers for delete to authenticated using (client_id = (select public.my_member_id()));

create policy ev_read on public.community_events for select to authenticated using ((status <> 'hidden' and (select public.my_member_id()) is not null) or (select public.is_staff()));
create policy ev_ins on public.community_events for insert to authenticated with check ((client_id = (select public.my_member_id()) or (client_id is null and (select public.is_staff()))) and status = 'open' and starts_at > now());
create policy ev_upd on public.community_events for update to authenticated using (client_id = (select public.my_member_id()) or (select public.is_staff())) with check (client_id = (select public.my_member_id()) or (select public.is_staff()));
create policy ev_del on public.community_events for delete to authenticated using (client_id = (select public.my_member_id()) or (select public.is_admin()));

create policy rs_read on public.event_rsvps for select to authenticated using ((select public.my_member_id()) is not null or (select public.is_staff()));
create policy rs_ins on public.event_rsvps for insert to authenticated with check (client_id = (select public.my_member_id()));
create policy rs_del on public.event_rsvps for delete to authenticated using (client_id = (select public.my_member_id()));

create policy rp_ins on public.community_reports for insert to authenticated with check ((select public.my_member_id()) is not null and reporter = (select auth.uid()));
create policy rp_read on public.community_reports for select to authenticated using ((select public.is_staff()));
create policy rp_upd on public.community_reports for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create or replace function public.community_post_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if new.body ~ '(\+?91[\s-]?)?[6-9][0-9]{9}' or new.body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
      raise exception 'Remove phone numbers and email addresses from posts';
    end if;
    if (select count(*) from public.community_posts where client_id = new.client_id and created_at > now() - interval '1 day') >= 10 then
      raise exception 'Daily post limit reached';
    end if;
    select city into new.city from public.community_profiles where client_id = new.client_id;
  end if;
  return new;
end $$;
revoke execute on function public.community_post_rules() from anon, authenticated, public;
create trigger t_post_rules before insert on public.community_posts for each row execute function public.community_post_rules();

create or replace function public.event_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.details ~ '(\+?91[\s-]?)?[6-9][0-9]{9}' or new.place ~ '(\+?91[\s-]?)?[6-9][0-9]{9}' then raise exception 'Remove phone numbers from events'; end if;
  return new;
end $$;
revoke execute on function public.event_rules() from anon, authenticated, public;
create trigger t_event_rules before insert or update on public.community_events for each row execute function public.event_rules();

create or replace function public.rsvp_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap int; n int; st text; at timestamptz;
begin
  select capacity, status, starts_at into cap, st, at from public.community_events where id = new.event_id;
  if st <> 'open' or at < now() then raise exception 'This activity is closed'; end if;
  select count(*) into n from public.event_rsvps where event_id = new.event_id;
  if cap is not null and n >= cap then raise exception 'This activity is full'; end if;
  return new;
end $$;
revoke execute on function public.rsvp_rules() from anon, authenticated, public;
create trigger t_rsvp before insert on public.event_rsvps for each row execute function public.rsvp_rules();

-- Leaderboard: only members who opted in; only behaviour metrics, never body data.
create or replace function public.leaderboard(only_city text default null)
returns table (alias text, city text, streak int, on_plan_pct int, active_min_7d int, checkins_7d int, points int, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_member_id();
begin
  if me is null then return; end if;
  return query
  with m as (
    select cp.client_id, cp.alias, cp.city from public.community_profiles cp join public.clients c on c.id = cp.client_id
    where cp.show_on_leaderboard and c.erased_at is null and public.has_consent(c.id, 'community') and public.has_consent(c.id, 'coaching_core')
      and (only_city is null or lower(cp.city) = lower(only_city))
  ), s as (
    select m.*, public.client_streak(m.client_id) as st,
      (select case when count(*) filter (where l.adherence <> 'unplanned') = 0 then 0
         else round(100.0 * count(*) filter (where l.adherence in ('as_planned', 'swapped')) / count(*) filter (where l.adherence <> 'unplanned')) end
       from public.meal_logs l where l.client_id = m.client_id and (l.eaten_at at time zone 'Asia/Kolkata')::date > public.ist_today() - 7)::int as op,
      (select coalesce(sum(v.minutes), 0) from public.movement_logs v where v.client_id = m.client_id and v.performed_on > public.ist_today() - 7)::int as am,
      (select count(*) from public.daily_checkins d where d.client_id = m.client_id and d.day > public.ist_today() - 7)::int as ck
    from m
  )
  select s.alias, s.city, s.st, s.op, s.am, s.ck,
    (least(s.st, 30) * 2 + s.op * 0.4 + least(s.am, 300) * 0.1 + s.ck * 4)::int, s.client_id = me
  from s order by 7 desc, s.alias limit 100;
end $$;
grant execute on function public.leaderboard(text) to authenticated;
revoke execute on function public.leaderboard(text) from anon, public;

-- Leaving the community removes everything public at once.
create or replace function public.consent_withdrawal_effects() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hd jsonb;
begin
  if old.withdrawn_at is null and new.withdrawn_at is not null then
    if new.purpose = 'health_disclosure' and not public.has_consent(new.client_id, 'health_disclosure') then
      select to_jsonb(h) into hd from public.client_health_disclosures h where h.client_id = new.client_id;
      if hd is not null then
        perform public.seal(new.client_id, 'client_health_disclosures', 'health_disclosure consent withdrawn', hd);
        delete from public.client_health_disclosures where client_id = new.client_id;
      end if;
    elsif new.purpose = 'community' and not public.has_consent(new.client_id, 'community') then
      delete from public.community_profiles where client_id = new.client_id;
    elsif new.purpose = 'coaching_core' and not public.has_consent(new.client_id, 'coaching_core') then
      delete from public.community_profiles where client_id = new.client_id;
      update public.enrolments set status = 'withdrawn' where client_id = new.client_id and status in ('trial', 'active', 'paused');
      update public.plans set status = 'archived' where client_id = new.client_id and status in ('approved', 'published');
      insert into public.data_requests (client_id, kind, details, status)
      values (new.client_id, 'erasure', 'Coaching consent withdrawn on ' || to_char(new.withdrawn_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') ||
        ' IST. Processing stopped. Erase from the Admin screen: the data leaves the app and a sealed copy is kept for the one-year legal period, then destroyed.', 'open');
    end if;
  end if;
  return null;
end $$;

-- ---------- Marketplace (third-party listings; links out, no payments) ----------
create table if not exists public.market_listings (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('scale_body', 'scale_kitchen', 'restaurant_meal', 'merchandise', 'nutrition')),
  title text not null check (length(title) between 3 and 120),
  description text check (length(description) <= 1000),
  seller_name text not null,
  seller_address text,
  seller_contact text,
  city text,
  price_inr numeric check (price_inr >= 0),
  url text check (url ~ '^https://'),
  kcal numeric, protein_g numeric, carb_g numeric, fat_g numeric, fibre_g numeric,
  serving_desc text,
  nutrition_basis text check (nutrition_basis in ('declared_by_seller', 'lab_report', 'computed_from_ifct')),
  fssai_licence text check (fssai_licence ~ '^[0-9]{14}$'),
  return_policy text,
  is_sample boolean not null default false,
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint food_needs_fssai check (category not in ('restaurant_meal', 'nutrition') or is_sample or fssai_licence is not null),
  constraint meal_needs_nutrition check (category <> 'restaurant_meal' or (kcal is not null and protein_g is not null and nutrition_basis is not null))
);
alter table public.market_listings enable row level security;
create policy ml_read on public.market_listings for select to authenticated using (active or (select public.is_admin()));
create policy ml_write on public.market_listings for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create trigger t_audit after insert or update or delete on public.market_listings for each row execute function public.audit_row('full');

insert into public.market_listings (category, title, description, seller_name, city, price_inr, kcal, protein_g, carb_g, fat_g, fibre_g, serving_desc, nutrition_basis, is_sample) values
('scale_body', 'Digital body weight scale', '0.1 kg steps, up to 180 kg, auto-off. Weigh at the same time each morning.', 'Sample seller', null, 1299, null, null, null, null, null, null, null, true),
('scale_kitchen', 'Kitchen scale, 1 g steps', 'Up to 5 kg with tare. Weigh raw dal, rice and paneer to match your plan.', 'Sample seller', null, 449, null, null, null, null, null, null, null, true),
('restaurant_meal', 'Paneer tikka bowl with brown rice', 'Grilled paneer, brown rice, salad, mint chutney.', 'Sample kitchen', 'Delhi', 329, 520, 28, 48, 22, 7, '1 bowl, 380 g', 'declared_by_seller', true),
('restaurant_meal', 'Moong dal chilla plate', 'Two chillas with curd and green chutney.', 'Sample kitchen', 'Mumbai', 199, 360, 21, 42, 11, 8, '2 chillas + 100 g curd', 'declared_by_seller', true),
('merchandise', 'Get Lehenga Ready shaker bottle', '700 ml, leak-proof, BPA-free.', 'The Health Company', null, 399, null, null, null, null, null, null, null, true),
('nutrition', 'Unflavoured whey protein, 1 kg', 'Label must show FSSAI licence number before listing goes live.', 'Sample seller', null, 2199, 120, 24, 3, 1.5, 0, '1 scoop, 30 g', 'declared_by_seller', true);

-- ---------- Coach roster: new self sign-ups and unread messages ----------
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
    d.plan_status_this_week, d.safety, d.paused_today,
    d.flags
      || case when e.source = 'self_signup' and not exists (select 1 from public.targets t where t.client_id = d.client_id) then array['new_signup'] else '{}'::text[] end
      || case when exists (select 1 from public.messages m where m.client_id = d.client_id and not m.from_staff and m.read_at is null) then array['unread_message'] else '{}'::text[] end,
    d.priority
  from public.coach_dashboard() d
  join public.clients c on c.id = d.client_id
  join public.enrolments e on e.client_id = d.client_id and e.status in ('trial', 'active', 'paused')
$$;
grant execute on function public.coach_roster() to authenticated;
revoke execute on function public.coach_roster() from anon, public;

-- templates also carry workouts
alter table public.plan_templates add column if not exists sessions jsonb not null default '[]'::jsonb;
