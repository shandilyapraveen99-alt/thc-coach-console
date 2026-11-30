-- Synthetic demo data for testing the coach console. All names and values are invented.
-- Runs through the same row-level security and safety triggers as the app (acts as Demo Coach).
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

do $$
declare
  coach uuid := '10000000-0000-4000-a000-000000000002';
  prog uuid; core uuid; hdn uuid; wk date; today date; r record; cid uuid; tg uuid; pl uuid; d int; i int;
  rec jsonb := '{}'; tdee numeric; kc int; wl numeric;
  people jsonb := '[
    {"n":"Ananya Sharma (demo)","age":26,"h":162,"w":[68.0,67.4,66.9,66.5,66.1],"act":"moderate","diet":"veg","ev":75,"st":"active","scenario":"on_track"},
    {"n":"Riya Kapoor (demo)","age":28,"h":158,"w":[74.0,72.6,71.5,70.2,69.0],"act":"sedentary","diet":"egg","ev":60,"st":"active","scenario":"rapid_loss"},
    {"n":"Meera Iyer (demo)","age":30,"h":165,"w":[78.0,null,null,null,77.6],"act":"sedentary","diet":"veg","ev":90,"st":"trial","scenario":"clearance"},
    {"n":"Sana Khan (demo)","age":27,"h":160,"w":[70.0,69.6,69.1,68.8,68.5],"act":"moderate","diet":"halal","ev":45,"st":"active","scenario":"no_logs"},
    {"n":"Pooja Nair (demo)","age":25,"h":155,"w":[62.0,61.6,61.2,60.9,60.7],"act":"moderate","diet":"veg","ev":10,"st":"active","scenario":"paused"},
    {"n":"Kavya Reddy (demo)","age":24,"h":168,"w":[71.0,null,70.5,null,null],"act":"heavy","diet":"veg","ev":120,"st":"trial","scenario":"new"}
  ]';
  p jsonb;
begin
  select id into prog from public.programs where slug = 'get-lehenga-ready';
  select id into core from public.consent_notices where purpose = 'coaching_core';
  select id into hdn from public.consent_notices where purpose = 'health_disclosure';
  today := public.ist_today(); wk := today - (extract(isodow from today)::int - 1);

  perform pg_temp.as_user(coach);
  -- Coach approves the starter recipes, except the two using the flagged chicken entry
  update public.recipes set status = 'approved' where status = 'draft' and name not in ('Chicken curry', 'Tandoori chicken');
  for r in select id, name from public.recipes loop rec := rec || jsonb_build_object(r.name, r.id); end loop;

  for p in select * from jsonb_array_elements(people) loop
    insert into public.clients (full_name, phone, whatsapp, email, created_by)
      values (p->>'n', '+91 90000 0000' || (random() * 9)::int, null, null, coach) returning id into cid;
    insert into public.enrolments (client_id, program_id, coach_id, status, start_date, event_date)
      values (cid, prog, coach, (p->>'st')::public.enrolment_status, today - 28, today + (p->>'ev')::int);
    insert into public.consents (client_id, notice_id, purpose, method, evidence_ref) values (cid, core, 'x', 'signed_form_recorded_by_staff', 'DEMO-FORM-' || left(cid::text, 8));
    insert into public.client_intake (client_id, age_years, sex, height_cm, weight_kg, state, activity_level, diet_pref, occupation, motivation_score,
      stress_level, water_l, sleep_h, meals_per_day, long_term_goal, current_routine)
      values (cid, (p->>'age')::int, 'female', (p->>'h')::numeric, (p->'w'->>0)::numeric, 'Delhi', p->>'act', p->>'diet', 'Office job, 9–6', 8, 'moderate', 2.0, 7, 4,
        'Fit into the lehenga and keep the habits after the wedding', '{"breakfast":"Poha and tea","lunch":"Dal, rice, sabzi","dinner":"Roti, sabzi"}');
    for i in 0..4 loop
      if (p->'w'->>i) is not null then
        insert into public.measurements (client_id, measured_on, weight_kg, waist_cm, note)
          values (cid, today - 28 + i * 7, (p->'w'->>i)::numeric, round(((p->'w'->>i)::numeric * 1.18)::numeric, 1), case when i = 0 then 'Intake' end);
      end if;
    end loop;

    if p->>'scenario' = 'clearance' then
      insert into public.safety_screens (client_id, confirmed_adult, pregnant_or_breastfeeding, condition_under_treatment, takes_prescribed_medication,
        current_injury_or_pain, eating_disorder_history, recent_surgery_or_hospitalisation) values (cid, true, 'no', true, true, false, 'no', false);
      insert into public.consents (client_id, notice_id, purpose, method, evidence_ref) values (cid, hdn, 'x', 'signed_form_recorded_by_staff', 'DEMO-HEALTH-' || left(cid::text, 8));
      insert into public.client_health_disclosures (client_id, periods_regular, diagnosed, current_condition, medication, food_allergies)
        values (cid, 'No', '{Thyroid condition}', 'Hypothyroidism (as told by client)', 'Thyroxine — dose per her doctor (as told)', 'None known');
    else
      insert into public.safety_screens (client_id, confirmed_adult, pregnant_or_breastfeeding, condition_under_treatment, takes_prescribed_medication,
        current_injury_or_pain, eating_disorder_history, recent_surgery_or_hospitalisation) values (cid, true, 'no', false, false, false, 'no', false);
    end if;

    select x::numeric into wl from jsonb_array_elements_text(p->'w') with ordinality t(x, o) where x is not null order by o desc limit 1;
    -- ICMR-NIN 2020 requirement (FAO/WHO/UNU 2004 BMR, women 18–29 / 30–59, −9%, × PAL)
    tdee := round((case when (p->>'age')::int < 30 then 14.818 * wl + 486.6 else 8.126 * wl + 845.6 end)
              * 0.91 * (case p->>'act' when 'sedentary' then 1.4 when 'moderate' then 1.8 else 2.3 end));
    kc := greatest(1200, (round((tdee - 500) / 10) * 10)::int);
    insert into public.targets (client_id, kcal, protein_g, water_l, steps_per_day, active_minutes_per_week, reason, basis)
      values (cid, kc, ceil(0.83 * wl) + 10, 2.5, 8000, 150, 'Demo: 500 kcal/day deficit, protein above RDA minimum',
        jsonb_build_object('tdee_kcal', tdee, 'method', 'ICMR-NIN 2020: BMR (FAO/WHO/UNU 2004) × 0.91 × PAL', 'requested_deficit_kcal', 500,
          'sources', jsonb_build_array('ICMR_NIN_2020', 'FAO_WHO_UNU_2004', 'AHA_ACC_TOS_2013')))
      returning id into tg;

    if p->>'scenario' <> 'clearance' then
      insert into public.plans (client_id, week_start, target_id, coach_note, movement_note)
        values (cid, wk, tg, 'Eat slowly, water before meals, and log every meal — even the off-plan ones.', '30 min brisk walk daily; Surya Namaskar 3×/week; 8,000 steps.')
        returning id into pl;
      for d in 0..6 loop
        insert into public.plan_meals (plan_id, day_index, slot, recipe_id, servings, alternative_recipe_ids) values
          (pl, d, 'breakfast', (rec->>case when p->>'diet' in ('egg','halal') and d % 2 = 1 then 'Egg bhurji' else 'Moong dal chilla' end)::uuid, 1, '{}'),
          (pl, d, 'mid_morning', (rec->>'Sprouts salad')::uuid, 1, '{}'),
          (pl, d, 'lunch', (rec->>case when d % 2 = 0 then 'Dal tadka' else 'Rajma' end)::uuid, 1, array[(rec->>'Chana masala')::uuid]),
          (pl, d, 'lunch', (rec->>'Steamed rice')::uuid, 0.5, array[(rec->>'Roti (4)')::uuid]),
          (pl, d, 'dinner', (rec->>case when p->>'diet' = 'halal' and d % 3 = 0 then 'Fish curry' when d % 2 = 0 then 'Palak paneer' else 'Mixed veg sabzi' end)::uuid, 1, '{}'),
          (pl, d, 'dinner', (rec->>'Roti (4)')::uuid, 0.5, '{}');
      end loop;
      update public.plans set status = 'approved' where id = pl;
      if p->>'scenario' <> 'new' then update public.plans set status = 'published' where id = pl; end if;
    end if;

    -- Logs (last 14 days); the "no_logs" client stops 4 days ago, the paused client is travelling
    for d in 0..13 loop
      continue when p->>'scenario' = 'no_logs' and d < 4;
      continue when p->>'scenario' in ('clearance', 'new') and d > 2;
      insert into public.meal_logs (client_id, eaten_at, slot, recipe_id, servings, adherence)
        values (cid, (today - d)::timestamp + time '08:30' - interval '5 hours 30 minutes', 'breakfast', (rec->>'Moong dal chilla')::uuid, 1, 'as_planned'),
               (cid, (today - d)::timestamp + time '13:30' - interval '5 hours 30 minutes', 'lunch', (rec->>'Dal tadka')::uuid, 1, case when d % 5 = 0 then 'swapped' else 'as_planned' end);
      insert into public.meal_logs (client_id, eaten_at, slot, description, kcal_est, adherence)
        select cid, (today - d)::timestamp + time '19:00' - interval '5 hours 30 minutes', 'evening_snack', 'Samosa at office party', 260, 'extra' where d % 6 = 2;
      insert into public.movement_logs (client_id, performed_on, activity_code, minutes, steps)
        values (cid, today - d, case d % 3 when 0 then '17200' when 1 then '02180' else '03033' end, case d % 3 when 0 then 35 when 1 then 20 else 40 end,
                case when d % 3 = 0 then 7200 end);
      if d % 4 = 1 then
        insert into public.movement_logs (client_id, performed_on, activity_code, minutes, kcal_user) values (cid, today - d, '05010', 25, 70);
      end if;
      insert into public.daily_checkins (client_id, day, water_l, sleep_h, energy, hunger, mood, note)
        values (cid, today - d, 2.0 + (d % 3) * 0.3, 6.5 + (d % 2), case when p->>'scenario' = 'rapid_loss' then 2 else 3 + (d % 2) end, 3, 4,
                case when p->>'scenario' = 'rapid_loss' and d = 0 then 'Feeling tired and dizzy in the evenings' end);
    end loop;

    if p->>'scenario' = 'paused' then
      insert into public.pauses (client_id, starts_on, ends_on, reason, note) values (cid, today - 1, today + 3, 'travel', 'Family trip to Jaipur for wedding shopping');
    end if;
    if p->>'scenario' in ('on_track', 'paused') then
      insert into public.reviews (client_id, coach_id, kind, summary) values (cid, coach, 'routine_weekly', 'Week 4 review: steady loss, logging consistent. Keep plan; add one more protein serving at breakfast.');
    end if;
  end loop;
  reset role;
end $$;

select c.full_name, d.flags, d.priority from public.clients c join lateral (select * from public.coach_dashboard() x where x.client_id = c.id) d on true;
