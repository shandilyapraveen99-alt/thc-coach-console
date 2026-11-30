-- Recipe nutrition score v2: Index of Nutritional Quality (INQ; Hansen, Wyse & Sorenson 1979)
-- against ICMR-NIN 2020 RDAs and estimated energy requirements for the Indian reference adult
-- man (65 kg) and woman (55 kg), sedentary. INQ = (nutrient / RDA) ÷ (energy / EER).
-- Score = mean over the nutrients below of min(INQ, 1) × 100. Recipes only, never people.

create table if not exists public.nutrient_references (
  nutrient text not null,          -- column name in per_serving
  sex public.sex_at_birth not null,
  value numeric not null,
  unit text not null,
  kind text not null,              -- 'RDA' or 'EER'
  source_id text not null references public.sources(id),
  note text,
  primary key (nutrient, sex)
);
alter table public.nutrient_references enable row level security;
create policy read_ref on public.nutrient_references for select to authenticated using (true);
create policy admin_ref on public.nutrient_references for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.nutrient_references (nutrient, sex, value, unit, kind, source_id, note) values
 ('kcal','female',1660,'kcal/d','EER','ICMR_NIN_2020','Sedentary woman, 55 kg'),
 ('kcal','male',2110,'kcal/d','EER','ICMR_NIN_2020','Sedentary man, 65 kg'),
 ('protein_g','female',45.7,'g/d','RDA','ICMR_NIN_2020','0.83 g/kg × 55 kg'),
 ('protein_g','male',54.0,'g/d','RDA','ICMR_NIN_2020','0.83 g/kg × 65 kg'),
 ('calcium_mg','female',1000,'mg/d','RDA','ICMR_NIN_2020',null),
 ('calcium_mg','male',1000,'mg/d','RDA','ICMR_NIN_2020',null),
 ('magnesium_mg','female',370,'mg/d','RDA','ICMR_NIN_2020',null),
 ('magnesium_mg','male',440,'mg/d','RDA','ICMR_NIN_2020',null),
 ('iron_mg','female',29,'mg/d','RDA','ICMR_NIN_2020',null),
 ('iron_mg','male',19,'mg/d','RDA','ICMR_NIN_2020',null),
 ('zinc_mg','female',13.2,'mg/d','RDA','ICMR_NIN_2020','Some reproductions of the brief note print 13.0; confirm against the full report'),
 ('zinc_mg','male',17,'mg/d','RDA','ICMR_NIN_2020',null),
 ('folate_ug','female',220,'µg/d','RDA','ICMR_NIN_2020','IFCT reports total folates; treated as equivalent'),
 ('folate_ug','male',300,'µg/d','RDA','ICMR_NIN_2020','IFCT reports total folates; treated as equivalent'),
 ('vit_b12_ug','female',2.2,'µg/d','RDA','ICMR_NIN_2020',null),
 ('vit_b12_ug','male',2.2,'µg/d','RDA','ICMR_NIN_2020',null)
on conflict (nutrient, sex) do update set value = excluded.value, note = excluded.note;

insert into public.sources (id, title, publisher, year, url, citation, notes, licence_status) values
('INQ_1979', 'Nutritional quality index of foods', 'Hansen RG, Wyse BW, Sorenson AW', 1979, 'https://agris.fao.org/search/en/records/65ddf5487c7033e84be90dce',
 'Hansen RG, Wyse BW, Sorenson AW. Nutritional Quality Index of Foods. Westport, CT: AVI Publishing; 1979.',
 'Index of Nutritional Quality (INQ) = share of nutrient requirement supplied ÷ share of energy requirement supplied. INQ ≥ 1 means the food supplies the nutrient at least in proportion to its energy.', 'open')
on conflict (id) do nothing;
update public.sources set title = 'Recipe nutrition score v2 (INQ against ICMR-NIN 2020)', publisher = 'THC Engine',
  citation = 'Score = mean over protein, calcium, magnesium, iron, zinc, folate and vitamin B12 of min(INQ, 1) × 100, where INQ = (nutrient ÷ ICMR-NIN 2020 RDA) ÷ (energy ÷ ICMR-NIN 2020 EER). Calculated separately for the reference Indian woman and man (sedentary). Fibre, potassium and vitamin E are shown but not scored because ICMR-NIN 2020 sets no RDA for them.',
  notes = 'Method: INQ_1979. Reference values: ICMR_NIN_2020 (table nutrient_references). Recipes only; never applied to people.', url = null
  where id = 'SCORE_METHOD_V1';

alter table public.recipes add column if not exists nutrition_score_male numeric;
alter table public.recipes add column if not exists score_detail jsonb;

create or replace function public.recipe_score(ps jsonb, s public.sex_at_birth) returns jsonb
language sql stable set search_path = '' as $$
  with e as (select value eer from public.nutrient_references where nutrient = 'kcal' and sex = s),
  n as (
    select r.nutrient, r.value rda,
      case when (ps->>'kcal')::numeric > 0
        then ((ps->>r.nutrient)::numeric / r.value) / ((ps->>'kcal')::numeric / (select eer from e)) end inq
    from public.nutrient_references r where r.sex = s and r.nutrient <> 'kcal')
  select jsonb_build_object(
    'score', round(avg(least(coalesce(inq, 0), 1)) * 100, 0),
    'inq', jsonb_object_agg(nutrient, round(coalesce(inq, 0), 2)))
  from n
$$;

create or replace function public.compute_recipe(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; sv int; tot jsonb; tags text[]; f jsonb; m jsonb;
begin
  select servings into sv from public.recipes where id = rid;
  select
    coalesce(sum(fd.kcal * ri.grams / 100), 0) as kcal, coalesce(sum(fd.protein_g * ri.grams / 100), 0) as p,
    coalesce(sum(fd.fat_g * ri.grams / 100), 0) as fat, coalesce(sum(fd.carb_g * ri.grams / 100), 0) as cho,
    coalesce(sum(fd.fibre_g * ri.grams / 100), 0) as fib, coalesce(sum(fd.calcium_mg * ri.grams / 100), 0) as ca,
    coalesce(sum(fd.iron_mg * ri.grams / 100), 0) as fe, coalesce(sum(fd.magnesium_mg * ri.grams / 100), 0) as mg,
    coalesce(sum(fd.potassium_mg * ri.grams / 100), 0) as k, coalesce(sum(fd.zinc_mg * ri.grams / 100), 0) as zn,
    coalesce(sum(fd.sodium_mg * ri.grams / 100), 0) as na, coalesce(sum(fd.folate_ug * ri.grams / 100), 0) as fol,
    coalesce(sum(fd.vit_e_mg * ri.grams / 100), 0) as ve, coalesce(sum(fd.vit_b12_ug * ri.grams / 100), 0) as b12,
    coalesce(sum(ri.grams), 0) as grams, array_agg(distinct fd.source_id) filter (where fd.source_id is not null) as srcs,
    bool_or(fd.vit_b12_ug is null) as b12_missing
  into r
  from public.recipe_ingredients ri join public.foods fd on fd.id = ri.food_id where ri.recipe_id = rid;

  select coalesce(array_agg(distinct t), '{}') into tags
  from public.recipe_ingredients ri join public.foods fd on fd.id = ri.food_id, unnest(fd.diet_tags) t where ri.recipe_id = rid;

  tot := jsonb_build_object(
    'kcal', round(r.kcal / sv, 1), 'protein_g', round(r.p / sv, 1), 'fat_g', round(r.fat / sv, 1),
    'carb_g', round(r.cho / sv, 1), 'fibre_g', round(r.fib / sv, 1), 'calcium_mg', round(r.ca / sv, 1),
    'iron_mg', round(r.fe / sv, 2), 'magnesium_mg', round(r.mg / sv, 1), 'potassium_mg', round(r.k / sv, 1),
    'zinc_mg', round(r.zn / sv, 2), 'sodium_mg', round(r.na / sv, 1), 'folate_ug', round(r.fol / sv, 1),
    'vit_e_mg', round(r.ve / sv, 2), 'vit_b12_ug', round(r.b12 / sv, 2), 'grams', round(r.grams / sv),
    'b12_incomplete', coalesce(r.b12_missing, false), 'sources', to_jsonb(coalesce(r.srcs, '{}')));

  f := public.recipe_score(tot, 'female'); m := public.recipe_score(tot, 'male');
  update public.recipes set per_serving = tot, diet_tags = tags,
    nutrition_score = case when r.kcal > 0 then (f->>'score')::numeric end,
    nutrition_score_male = case when r.kcal > 0 then (m->>'score')::numeric end,
    score_detail = jsonb_build_object('female', f, 'male', m), score_method = 'INQ_ICMR_2020_v2'
  where id = rid;
end $$;
revoke execute on function public.compute_recipe(uuid) from authenticated, anon, public;
grant execute on function public.recipe_score(jsonb, public.sex_at_birth) to authenticated;

-- Recompute every recipe with corrected food data and the new score
select public.compute_recipe(id) from public.recipes;
