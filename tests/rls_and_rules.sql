-- End-to-end rule and row-level-security test. Run as the database owner.
-- Uses synthetic users 0000…0001 (admin), …0002 (coach A), …0003 (coach B), …0004 (client login).
create temp table r (n serial, step text, expect text, got text, detail text);
grant all on r to authenticated; grant all on sequence r_n_seq to authenticated;

create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

do $$
declare
  A uuid := '00000000-0000-4000-a000-000000000002';
  B uuid := '00000000-0000-4000-a000-000000000003';
  C uuid := '00000000-0000-4000-a000-000000000004';
  ADM uuid := '00000000-0000-4000-a000-000000000001';
  x uuid; prog uuid; tg uuid; pl uuid; rc uuid; n int; v numeric; core uuid; hd uuid;
begin
  select id into prog from public.programs where slug = 'get-lehenga-ready';
  select id into core from public.consent_notices where purpose = 'coaching_core';
  select id into hd from public.consent_notices where purpose = 'health_disclosure';
  select id into rc from public.recipes where name = 'Dal tadka';

  -- 1–2 coach A creates and enrols a client
  perform pg_temp.as_user(A);
  insert into public.clients (full_name, phone, created_by) values ('Test Bride (synthetic)', '+910000000000', A) returning id into x;
  insert into public.enrolments (client_id, program_id, coach_id, status, start_date, event_date)
    values (x, prog, A, 'trial', public.ist_today() - 21, public.ist_today() + 70);
  insert into r(step, expect, got) values ('coach creates + enrols client', 'ok', 'ok');

  -- 3–4 coach B cannot see or take the client
  reset role; perform pg_temp.as_user(B);
  select count(*) into n from public.clients where id = x;
  insert into r(step, expect, got) values ('other coach cannot read client', '0 rows', n || ' rows');
  begin
    insert into public.enrolments (client_id, program_id, coach_id) values (x, prog, B);
    insert into r(step, expect, got) values ('other coach cannot enrol client', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('other coach cannot enrol client', 'blocked', 'blocked', sqlerrm); end;

  -- 5 intake
  reset role; perform pg_temp.as_user(A);
  insert into public.client_intake (client_id, age_years, sex, height_cm, weight_kg, activity_level, diet_pref)
    values (x, 27, 'female', 165, 72, 'moderate', 'veg');
  insert into public.measurements (client_id, measured_on, weight_kg, waist_cm) values (x, public.ist_today() - 21, 72, 86);
  insert into public.measurements (client_id, measured_on, weight_kg, waist_cm) values (x, public.ist_today() - 7, 70.4, 84);
  insert into public.measurements (client_id, measured_on, weight_kg, waist_cm) values (x, public.ist_today(), 70.0, 83.5);

  -- 6–8 targets safety
  begin
    insert into public.targets (client_id, kcal, protein_g, basis) values (x, 1100, 60, '{"tdee_kcal": 2545}');
    insert into r(step, expect, got) values ('target below 1200 floor', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('target below 1200 floor', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.targets (client_id, kcal, protein_g, basis) values (x, 1600, 60, '{"tdee_kcal": 2545}');
    insert into r(step, expect, got) values ('deficit above 750', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('deficit above 750', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.targets (client_id, kcal, protein_g, basis) values (x, 1800, 40, '{"tdee_kcal": 2545}');
    insert into r(step, expect, got) values ('protein below RDA', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('protein below RDA', 'blocked', 'blocked', sqlerrm); end;
  insert into public.targets (client_id, kcal, protein_g, basis) values (x, 1800, 59, '{"tdee_kcal": 2545}') returning id into tg;
  insert into r(step, expect, got) values ('valid target accepted', 'ok', 'ok');

  -- 9–10 consent
  begin
    insert into public.client_health_disclosures (client_id, food_allergies) values (x, 'peanut');
    insert into r(step, expect, got) values ('health data without consent', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('health data without consent', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.consents (client_id, notice_id, purpose, method) values (x, core, 'coaching_core', 'in_app');
    insert into r(step, expect, got) values ('coach cannot fake in-app consent', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('coach cannot fake in-app consent', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.consents (client_id, notice_id, purpose, method) values (x, core, 'coaching_core', 'signed_form_recorded_by_staff');
    insert into r(step, expect, got) values ('staff consent needs evidence', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('staff consent needs evidence', 'blocked', 'blocked', sqlerrm); end;
  insert into public.consents (client_id, notice_id, purpose, method, evidence_ref) values (x, core, 'x', 'signed_form_recorded_by_staff', 'Signed form TEST-001');
  insert into public.consents (client_id, notice_id, purpose, method, evidence_ref) values (x, hd, 'x', 'signed_form_recorded_by_staff', 'Signed form TEST-001');
  insert into public.client_health_disclosures (client_id, food_allergies) values (x, 'none (synthetic)');
  insert into r(step, expect, got) values ('consents recorded with evidence; health data saved', 'ok', 'ok');

  -- 11–15 plan gate
  insert into public.plans (client_id, week_start, target_id) values (x, public.ist_today() - extract(isodow from public.ist_today())::int + 1, tg) returning id into pl;
  insert into public.plan_meals (plan_id, day_index, slot, recipe_id) values (pl, 0, 'lunch', rc);
  begin
    update public.plans set status = 'approved' where id = pl;
    insert into r(step, expect, got) values ('approve plan with draft recipe', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('approve plan with draft recipe', 'blocked', 'blocked', sqlerrm); end;
  update public.recipes set status = 'approved' where id = rc;
  update public.plans set status = 'approved' where id = pl;
  insert into r(step, expect, got) values ('coach approves recipe and plan', 'ok', 'ok');
  begin
    update public.plans set status = 'published' where id = pl;
    insert into r(step, expect, got) values ('publish without safety screen', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('publish without safety screen', 'blocked', 'blocked', sqlerrm); end;
  insert into public.safety_screens (client_id, confirmed_adult, pregnant_or_breastfeeding, condition_under_treatment, takes_prescribed_medication,
    current_injury_or_pain, eating_disorder_history, recent_surgery_or_hospitalisation) values (x, true, 'no', false, true, false, 'no', false);
  begin
    update public.plans set status = 'published' where id = pl;
    insert into r(step, expect, got) values ('publish while clearance required', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('publish while clearance required', 'blocked', 'blocked', sqlerrm); end;
  update public.safety_screens set clearance = 'cleared', clearance_evidence = 'Synthetic test: doctor note ref TEST-DOC-1' where client_id = x;
  update public.plans set status = 'published' where id = pl;
  insert into r(step, expect, got) values ('publish after documented clearance', 'ok', 'ok');
  begin
    update public.plan_meals set servings = 2 where plan_id = pl;
    insert into r(step, expect, got) values ('edit published plan', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('edit published plan', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.recipe_ingredients (recipe_id, food_id, grams) values (rc, 'IT013', 50);
    insert into r(step, expect, got) values ('edit approved recipe', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('edit approved recipe', 'blocked', 'blocked', sqlerrm); end;
  insert into public.reviews (client_id, kind, summary) values (x, 'routine_weekly', 'Synthetic review');

  -- 16–19 client login
  reset role; perform pg_temp.as_user(ADM);
  update public.clients set auth_user_id = C where id = x;
  reset role; perform pg_temp.as_user(C);
  select count(*) into n from public.plans where client_id = x;
  insert into r(step, expect, got) values ('client sees published plan', '1 rows', n || ' rows');
  begin
    update public.profiles set role = 'admin' where id = C;
    insert into r(step, expect, got) values ('client self-promotes to admin', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('client self-promotes to admin', 'blocked', 'blocked', sqlerrm); end;
  begin
    insert into public.targets (client_id, kcal, protein_g, basis) values (x, 2500, 80, '{"tdee_kcal": 2545}');
    insert into r(step, expect, got) values ('client sets own targets', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('client sets own targets', 'blocked', 'blocked', sqlerrm); end;
  update public.safety_screens set takes_prescribed_medication = false, current_injury_or_pain = true where client_id = x;
  select count(*) into n from public.safety_screens where client_id = x and clearance = 'required' and cleared_by is null;
  insert into r(step, expect, got) values ('client changes answers -> clearance resets to required', '1', n::text);
  begin
    update public.safety_screens set clearance = 'cleared', clearance_evidence = 'Self-declared, no document' where client_id = x;
    insert into r(step, expect, got) values ('client clears own safety flag', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('client clears own safety flag', 'blocked', 'blocked', sqlerrm); end;
  insert into public.movement_logs (client_id, activity_code, minutes) values (x, '17200', 30) returning kcal_gross_est into v;
  insert into r(step, expect, got) values ('movement kcal = 4.8 MET × 70 kg × 0.5 h', '168', v::text);
  insert into public.movement_logs (client_id, activity_code, minutes, kcal_user) values (x, '02180', 20, 90);
  insert into public.meal_logs (client_id, slot, recipe_id, adherence) values (x, 'lunch', rc, 'as_planned');
  insert into public.daily_checkins (client_id, water_l, sleep_h, energy, hunger, mood) values (x, 2.5, 7, 4, 3, 4);

  -- admin cannot read health disclosures
  reset role; perform pg_temp.as_user(ADM);
  select count(*) into n from public.client_health_disclosures where client_id = x;
  insert into r(step, expect, got) values ('admin cannot read health disclosures', '0 rows', n || ' rows');
  select count(*) into n from public.audit_log;
  insert into r(step, expect, got) values ('admin reads audit log', '>0', case when n > 0 then '>0' else '0' end);

  -- dashboard visibility
  reset role; perform pg_temp.as_user(A);
  select count(*) into n from public.coach_dashboard();
  insert into r(step, expect, got) values ('coach A dashboard shows client', '1', n::text);
  select count(*) into n from public.audit_log;
  insert into r(step, expect, got) values ('coach cannot read audit log', '0', n::text);
  reset role; perform pg_temp.as_user(B);
  select count(*) into n from public.coach_dashboard();
  insert into r(step, expect, got) values ('coach B dashboard empty', '0', n::text);

  -- withdrawal is final
  reset role; perform pg_temp.as_user(C);
  update public.consents set withdrawn_at = now() where client_id = x and purpose = 'health_disclosure';
  begin
    update public.consents set withdrawn_at = null where client_id = x and purpose = 'health_disclosure';
    insert into r(step, expect, got) values ('un-withdraw consent', 'blocked', 'ALLOWED');
  exception when others then insert into r(step, expect, got, detail) values ('un-withdraw consent', 'blocked', 'blocked', sqlerrm); end;
  reset role;
end $$;

select n, step, expect, got, case when expect = got or (expect = '>0' and got = '>0') then 'PASS' else 'FAIL' end result, detail from r order by n;
