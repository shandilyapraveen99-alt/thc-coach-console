-- 0016: client app support
-- 1. New login is linked to the client record with the same email (unlinked, not erased only).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, phone, role) values (new.id, new.email, new.phone, 'client')
  on conflict (id) do nothing;
  if new.email is not null then
    update public.clients c set auth_user_id = new.id
    where c.id = (select c2.id from public.clients c2
                  where lower(c2.email) = lower(new.email) and c2.auth_user_id is null and c2.erased_at is null
                  order by c2.created_at desc limit 1);
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- 2. The signed-in client's own summary, including the coach's name and credentials (transparency).
create or replace function public.my_client()
returns table (client_id uuid, full_name text, email text, phone text, program text, brand text, event_label text,
  enrolment_status public.enrolment_status, start_date date, event_date date, outfit_fitting_date date, goal_weight_kg numeric,
  coach_name text, coach_credentials text, diet_pref text, sex public.sex_at_birth)
language sql stable security definer set search_path = '' as $$
  select c.id, c.full_name, c.email, c.phone, pr.name, pr.brand, pr.event_label, e.status, e.start_date, e.event_date,
    e.outfit_fitting_date, e.goal_weight_kg, co.full_name, co.credentials, i.diet_pref, i.sex
  from public.clients c
  left join lateral (select * from public.enrolments e where e.client_id = c.id order by e.created_at desc limit 1) e on true
  left join public.programs pr on pr.id = e.program_id
  left join public.profiles co on co.id = e.coach_id
  left join public.client_intake i on i.client_id = c.id
  where c.auth_user_id = auth.uid() and c.erased_at is null
$$;
grant execute on function public.my_client() to authenticated;
revoke execute on function public.my_client() from anon, public;

-- 3. App access status for the coach console.
create or replace function public.client_app_access(cid uuid)
returns table (linked boolean, login_email text, last_sign_in timestamptz, must_change boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.is_coach_of(cid) or public.is_admin()) then raise exception 'Not allowed'; end if;
  return query select c.auth_user_id is not null, u.email::text, u.last_sign_in_at,
    coalesce((u.raw_user_meta_data->>'must_change_password')::boolean, false)
  from public.clients c left join auth.users u on u.id = c.auth_user_id where c.id = cid;
end $$;
grant execute on function public.client_app_access(uuid) to authenticated;
revoke execute on function public.client_app_access(uuid) from anon, public;

-- 4. A client may change or delete only entries they recorded; coach entries stay as recorded.
create or replace function public.client_edit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if public.is_system() or public.is_staff() then return coalesce(new, old); end if;
  if tg_table_name = 'pauses' then who := old.created_by; else who := old.recorded_by; end if;
  if who is distinct from auth.uid() then raise exception 'This entry was recorded by your coach and can only be changed by them'; end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.client_edit_guard() from anon, authenticated, public;
drop trigger if exists t_client_guard on public.meal_logs;
create trigger t_client_guard before update or delete on public.meal_logs for each row execute function public.client_edit_guard();
drop trigger if exists t_client_guard on public.movement_logs;
create trigger t_client_guard before update or delete on public.movement_logs for each row execute function public.client_edit_guard();
drop trigger if exists t_client_guard on public.measurements;
create trigger t_client_guard before update or delete on public.measurements for each row execute function public.client_edit_guard();
drop trigger if exists t_client_guard on public.pauses;
create trigger t_client_guard before update or delete on public.pauses for each row execute function public.client_edit_guard();

-- 5. Clients cannot log into the future or more than 14 days back (keeps adherence data honest).
create or replace function public.client_log_window() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d date;
begin
  if public.is_system() or public.is_staff() then return new; end if;
  if tg_table_name = 'meal_logs' then d := (new.eaten_at at time zone 'Asia/Kolkata')::date;
  elsif tg_table_name = 'movement_logs' then d := new.performed_on;
  elsif tg_table_name = 'measurements' then d := new.measured_on;
  else d := new.day; end if;
  if d > public.ist_today() then raise exception 'Entries cannot be dated in the future'; end if;
  if d < public.ist_today() - 14 then raise exception 'Entries older than 14 days can be added by your coach'; end if;
  return new;
end $$;
revoke execute on function public.client_log_window() from anon, authenticated, public;
drop trigger if exists t_client_window on public.meal_logs;
create trigger t_client_window before insert or update on public.meal_logs for each row execute function public.client_log_window();
drop trigger if exists t_client_window on public.movement_logs;
create trigger t_client_window before insert or update on public.movement_logs for each row execute function public.client_log_window();
drop trigger if exists t_client_window on public.measurements;
create trigger t_client_window before insert or update on public.measurements for each row execute function public.client_log_window();
drop trigger if exists t_client_window on public.daily_checkins;
create trigger t_client_window before insert or update on public.daily_checkins for each row execute function public.client_log_window();
