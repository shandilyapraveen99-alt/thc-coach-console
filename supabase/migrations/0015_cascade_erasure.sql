-- 0015: allow cascade deletes of plan_meals when the parent plan is gone (erasure)
create or replace function public.plan_meal_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st public.plan_status; cid uuid; pid uuid := coalesce(new.plan_id, old.plan_id);
begin
  if public.is_system() then return coalesce(new, old); end if;
  select status, client_id into st, cid from public.plans where id = pid;
  if tg_op = 'DELETE' and st is null then return old; end if;
  if not (public.is_coach_of(cid) or public.is_admin()) then raise exception 'Only the assigned coach can edit plans'; end if;
  if st <> 'draft' then raise exception 'Only draft plans can be edited'; end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.plan_meal_rules() from anon, authenticated, public;
