alter table public.foods add column qa_flag text;
comment on column public.foods.qa_flag is 'Set when stored energy differs from the Atwater estimate (4P+9F+4C+2fibre) by >15% and >20 kcal; verify against the printed source before approving a recipe that uses it.';
create or replace function public.recipe_qa(rid uuid) returns text[]
language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(f.name || ': ' || f.qa_flag), '{}')
  from public.recipe_ingredients ri join public.foods f on f.id = ri.food_id
  where ri.recipe_id = rid and f.qa_flag is not null
$$;
grant execute on function public.recipe_qa(uuid) to authenticated;
