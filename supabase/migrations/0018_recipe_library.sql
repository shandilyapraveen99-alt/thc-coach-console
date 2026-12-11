-- 0018: recipe cuisines and library import (recipes arrive as draft = "Not reviewed"; a coach approves each)
alter table public.recipes add column if not exists cuisine text;
create index if not exists recipes_cuisine on public.recipes(cuisine);
update public.recipes set cuisine = case
  when name in ('Curd rice', 'Ragi mudde') then 'South Indian'
  when name = 'Fish curry' then 'Kerala'
  when name = 'Sprouts salad' then 'All-India'
  else 'North Indian' end
where cuisine is null;

create or replace function public.import_recipes(lib jsonb) returns table (added int, skipped int)
language plpgsql security definer set search_path = '' as $$
declare x jsonb; ing jsonb; rid uuid; a int := 0; s int := 0; pos int;
begin
  if not public.is_admin() then raise exception 'Only an admin can import the recipe library'; end if;
  if jsonb_typeof(lib) <> 'array' or jsonb_array_length(lib) > 200 then raise exception 'Send up to 200 recipes per batch'; end if;
  for x in select * from jsonb_array_elements(lib) loop
    if exists (select 1 from public.recipes r where lower(r.name) = lower(x->>'name')) then s := s + 1; continue; end if;
    insert into public.recipes (name, cuisine, meal_slots, prep_method, servings, steps, status, created_by)
    values (left(x->>'name', 120), left(x->>'cuisine', 60),
      (select coalesce(array_agg(v::public.meal_slot), '{}') from jsonb_array_elements_text(x->'meal_slots') v),
      left(x->>'prep_method', 60), greatest(1, coalesce((x->>'servings')::int, 1)),
      (select coalesce(array_agg(left(v, 400)), '{}') from jsonb_array_elements_text(x->'steps') v), 'draft', auth.uid())
    returning id into rid;
    pos := 0;
    for ing in select * from jsonb_array_elements(x->'ingredients') loop
      if exists (select 1 from public.foods f where f.id = ing->>0) then
        insert into public.recipe_ingredients (recipe_id, food_id, grams, position) values (rid, ing->>0, (ing->>1)::numeric, pos);
        pos := pos + 1;
      end if;
    end loop;
    a := a + 1;
  end loop;
  return query select a, s;
end $$;
revoke execute on function public.import_recipes(jsonb) from anon, public;
grant execute on function public.import_recipes(jsonb) to authenticated;
