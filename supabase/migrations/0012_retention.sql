-- Retention and erasure (DPDP Act 2023 s.8(7)–(8); DPDP Rules 2025 Rules 6, 8(2), 8(3); CERT-In Directions 2022).
-- Live data is erased when a purpose ends; a sealed copy needed for the one-year legal retention
-- is kept where no one can read it through the app, then destroyed automatically.

create extension if not exists pg_cron;

create table if not exists public.retention_settings (
  id boolean primary key default true check (id),
  inactive_months int not null default 12,       -- erase coaching data this long after the last activity of an ended programme
  legal_hold_days int not null default 366,      -- DPDP Rules 2025 Rule 8(3): ≥ 1 year from processing
  audit_log_days int not null default 400,       -- ≥ 1 year (Rule 6) and ≥ 180 days (CERT-In 2022)
  notice_hours int not null default 48,          -- Rule 8(2) notice before erasure
  updated_at timestamptz not null default now()
);
insert into public.retention_settings default values on conflict do nothing;
alter table public.retention_settings enable row level security;
create policy rs_read on public.retention_settings for select to authenticated using ((select public.is_staff()));
create policy rs_admin on public.retention_settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Sealed copies: RLS on, no policies → unreadable by every app user, including admin.
create table if not exists public.legal_hold (
  id bigint generated always as identity primary key,
  client_ref uuid not null,
  source_table text not null,
  reason text not null,
  payload jsonb not null,
  sealed_at timestamptz not null default now(),
  destroy_after timestamptz not null
);
alter table public.legal_hold enable row level security;
revoke all on public.legal_hold from anon, authenticated;

create or replace function public.seal(cid uuid, tbl text, why text, data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.legal_hold (client_ref, source_table, reason, payload, destroy_after)
  select cid, tbl, why, data, now() + make_interval(days => s.legal_hold_days) from public.retention_settings s
$$;
revoke execute on function public.seal(uuid, text, text, jsonb) from anon, authenticated, public;

-- Withdrawal of health-disclosure consent: stop processing at once (row leaves the app), keep a sealed copy for the legal period.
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
    elsif new.purpose = 'coaching_core' and not public.has_consent(new.client_id, 'coaching_core') then
      update public.enrolments set status = 'withdrawn' where client_id = new.client_id and status in ('trial', 'active', 'paused');
      update public.plans set status = 'archived' where client_id = new.client_id and status in ('approved', 'published');
      insert into public.data_requests (client_id, kind, details, status)
      values (new.client_id, 'erasure', 'Coaching consent withdrawn on ' || to_char(new.withdrawn_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') ||
        ' IST. Processing stopped. Erase from the Admin screen: the data leaves the app and a sealed copy is kept for the one-year legal period, then destroyed.', 'open');
    end if;
  end if;
  return null;
end $$;

-- Erase a client from the app (admin only). Live rows are deleted; a sealed copy is kept for the legal period.
create or replace function public.erase_client(cid uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare snap jsonb;
begin
  if not public.is_admin() then raise exception 'Only an administrator can erase a client'; end if;
  select jsonb_build_object(
    'client', (select to_jsonb(c) from public.clients c where c.id = cid),
    'intake', (select to_jsonb(i) from public.client_intake i where i.client_id = cid),
    'measurements', (select jsonb_agg(m) from public.measurements m where m.client_id = cid),
    'targets', (select jsonb_agg(t) from public.targets t where t.client_id = cid),
    'plans', (select jsonb_agg(p) from public.plans p where p.client_id = cid),
    'meal_logs', (select jsonb_agg(l) from public.meal_logs l where l.client_id = cid),
    'movement_logs', (select jsonb_agg(l) from public.movement_logs l where l.client_id = cid),
    'daily_checkins', (select jsonb_agg(l) from public.daily_checkins l where l.client_id = cid),
    'consents', (select jsonb_agg(c) from public.consents c where c.client_id = cid),
    'safety_screen', (select to_jsonb(s) from public.safety_screens s where s.client_id = cid),
    'reviews', (select jsonb_agg(r) from public.reviews r where r.client_id = cid),
    'pauses', (select jsonb_agg(p) from public.pauses p where p.client_id = cid)) into snap;
  if snap->'client' is null or snap->'client' = 'null'::jsonb then raise exception 'Client not found'; end if;
  perform public.seal(cid, 'client (all records)', coalesce(why, 'erasure'), snap);
  update public.data_requests set status = 'closed', resolved_at = now(), handled_by = auth.uid(),
    resolution = trim(coalesce(resolution, '') || ' Erased from the app on ' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD') || '; sealed copy destroyed automatically after the legal period.')
    where client_id = cid and status <> 'closed';
  delete from public.client_health_disclosures where client_id = cid;
  delete from public.clients where id = cid;   -- cascades to every client-owned table; requests keep a null client reference
end $$;
revoke execute on function public.erase_client(uuid, text) from anon, public;
grant execute on function public.erase_client(uuid, text) to authenticated;

-- Daily sweep: destroy expired sealed copies, prune old audit rows, raise erasure notices for inactive ended programmes.
create or replace function public.retention_sweep() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.retention_settings; destroyed int; pruned int; noticed int;
begin
  select * into s from public.retention_settings;
  delete from public.legal_hold where destroy_after < now(); get diagnostics destroyed = row_count;
  delete from public.audit_log where at < now() - make_interval(days => s.audit_log_days); get diagnostics pruned = row_count;
  with last_act as (
    select c.id, greatest(
      (select max(created_at) from public.meal_logs where client_id = c.id),
      (select max(created_at) from public.movement_logs where client_id = c.id),
      (select max(created_at) from public.daily_checkins where client_id = c.id),
      (select max(updated_at) from public.enrolments where client_id = c.id),
      c.created_at) last_at
    from public.clients c
    where not exists (select 1 from public.enrolments e where e.client_id = c.id and e.status in ('trial', 'active', 'paused'))
  ), due as (
    select id from last_act where last_at < now() - make_interval(months => s.inactive_months)
      and not exists (select 1 from public.data_requests d where d.client_id = last_act.id and d.kind = 'erasure' and d.status <> 'closed')
  )
  insert into public.data_requests (client_id, kind, details, status)
  select id, 'erasure', 'Retention period ended (' || s.inactive_months || ' months after the last activity of an ended programme). Send the client the ' ||
    s.notice_hours || '-hour erasure notice, then erase from the Admin screen.', 'open' from due;
  get diagnostics noticed = row_count;
  return jsonb_build_object('sealed_destroyed', destroyed, 'audit_pruned', pruned, 'erasure_notices', noticed, 'ran_at', now());
end $$;
revoke execute on function public.retention_sweep() from anon, authenticated, public;

select cron.schedule('thc-retention-sweep', '30 21 * * *', $$select public.retention_sweep()$$);  -- 03:00 IST daily
