-- Direct database sessions (migrations/seeding, no JWT) may load draft recipe ingredients.
create or replace function public.is_system() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.role(), '') not in ('authenticated', 'anon')
$$;
revoke execute on function public.is_system() from anon, authenticated;

create or replace function public.recipe_ingredient_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st text; rid uuid := coalesce(new.recipe_id, old.recipe_id);
begin
  if not (public.is_staff() or public.is_system()) then raise exception 'Only coaches can edit recipes'; end if;
  select status into st from public.recipes where id = rid;
  if st <> 'draft' then raise exception 'Approved recipes cannot be changed. Duplicate it to make a new version.'; end if;
  return coalesce(new, old);
end $$;
