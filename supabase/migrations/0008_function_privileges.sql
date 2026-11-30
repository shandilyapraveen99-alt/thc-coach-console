revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke execute on functions from anon, public;
revoke execute on function public.audit_row(), public.consent_rules(), public.consent_withdrawal_effects(), public.handle_new_user(),
  public.meal_log_rules(), public.movement_rules(), public.plan_meal_rules(), public.plan_rules(), public.recipe_after(),
  public.recipe_ingredient_after(), public.recipe_ingredient_rules(), public.recipe_rules(), public.safety_screen_rules(),
  public.target_rules(), public.touch_updated_at(), public.compute_recipe(uuid), public.latest_weight(uuid), public.is_system()
  from authenticated;
create or replace function public.has_consent(cid uuid, p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (auth.uid() is null or public.can_read_client(cid))
     and exists (select 1 from public.consents c where c.client_id = cid and c.purpose = p and c.withdrawn_at is null)
$$;
grant execute on function public.is_admin(), public.is_staff(), public.my_role(), public.is_coach_of(uuid), public.is_self(uuid),
  public.can_read_client(uuid), public.created_by_me(uuid), public.has_consent(uuid, text), public.ist_today(),
  public.coach_dashboard(), public.recipe_qa(uuid), public.set_user_role(uuid, public.app_role, text) to authenticated;
