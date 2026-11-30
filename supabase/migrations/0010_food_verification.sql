-- Food data checked against the published IFCT 2017 (Table 1 proximates; Table 5 minerals sampled).
alter table public.foods add column if not exists verification text;

-- Corrections where the stored value differed from the printed table
update public.foods set fat_g = 24.78, carb_g = 2.41, kcal = round(1278 / 4.184, 1),
  verification = 'Corrected to IFCT 2017 Table 1 (fat 24.78 g, carbohydrate 2.41 g, energy 1278 kJ); checked 2026-11-30'
  where id = 'IL003';
update public.foods set carb_g = 6.97,
  verification = 'Corrected to IFCT 2017 Table 1 (available carbohydrate 6.97 g); checked 2026-11-30'
  where id = 'IE033';

-- Everything else in Table 1 that was checked matched the print
update public.foods set verification = 'Matches IFCT 2017 Table 1 (protein, fat, fibre, carbohydrate, energy); checked 2026-11-30'
  where source_id = 'IFCT_2017' and verification is null and id !~ '^IT';
update public.foods set verification = 'Not tabulated in IFCT 2017 Table 1; energy derived as fat × 37 kJ/g (IFCT conversion factor)'
  where id ~ '^IT';
update public.foods set verification = 'USDA SR Legacy value; not an Indian source — use only where IFCT has no equivalent'
  where source_id = 'USDA_SR28';

-- Re-flag using IFCT's own energy conversion factors (kJ/g: protein 17, fat 37, available carbohydrate 17, fibre 8)
update public.foods set qa_flag = null where source_id = 'IFCT_2017';
update public.foods f set qa_flag =
  'Published energy ' || round(f.kcal * 4.184) || ' kJ differs from ' ||
  round(17 * coalesce(f.protein_g, 0) + 37 * coalesce(f.fat_g, 0) + 17 * coalesce(f.carb_g, 0) + 8 * coalesce(f.fibre_g, 0)) ||
  ' kJ calculated from the published macronutrients. The published value is used.'
where f.source_id = 'IFCT_2017' and f.id !~ '^IT' and f.kcal > 0
  and abs(f.kcal * 4.184 - (17 * coalesce(f.protein_g, 0) + 37 * coalesce(f.fat_g, 0) + 17 * coalesce(f.carb_g, 0) + 8 * coalesce(f.fibre_g, 0)))
      > greatest(0.15 * f.kcal * 4.184, 85);

update public.foods set qa_flag =
  'Published energy 1605 kJ (384 kcal) is about twice the 798 kJ (191 kcal) given by the published protein (19.44 g) and fat (12.64 g); likely a printing error in IFCT 2017. Prefer IN002/IN003 until NIN confirms.'
  where id = 'IN001';

comment on column public.foods.verification is 'How and when this row was checked against its source.';
