# THC Engine — Coach Console (v0.1, test)

One engine for every programme ("Get Lehenga Ready" is the first). Programmes sit on top; rules, data and safety checks live underneath and are shared.

**Status:** test build. Use synthetic data only until the consent notices, privacy policy and terms are reviewed by a lawyer.

## What is in this build

| Area | What it does | Where the rule is enforced |
|---|---|---|
| Clients | Add a client from the signed Client Info Sheet (sections 01–07); enrol in a programme | Database (row-level security: a coach sees only their own clients) |
| Consent | Records which notice version the client agreed to and the evidence; withdrawal is final and triggers deletion / an erasure request | Database triggers |
| Safety screen | 7 yes/no questions; any "yes" blocks publishing until a doctor's written clearance is recorded | Database trigger on `plans` |
| Health disclosures (08–09) | Separate consent; visible to the client and assigned coach only (not admin); not interpreted | Database policy |
| Targets | ICMR-NIN 2020 energy method; floors 1200/1500 kcal, max deficit 750 kcal/day, protein ≥ 0.83 g/kg | Browser shows it; database refuses anything outside |
| Recipes | Built from IFCT 2017 (USDA SR28 where IFCT has no item); nutrients and score computed in the database; coach approval locks the recipe | Database |
| Weekly plans | Draft → approved → published; only approved recipes; published plans locked | Database |
| Logs | Meals, movement (69 activities, 2024 Compendium MET values, energy estimate + client override), daily check-ins, measurements | Database |
| Triage | `coach_dashboard()` ranks clients: consent/safety gaps, rapid loss (> 1 kg/week), no logs 48 h, low energy, review due, no plan, weigh-in due, event ≤ 14 days | Database function |
| Audit | Every change to personal data logged (field names); coach decisions logged in full | Database triggers |

Automatic diet delivery is deliberately absent: nothing reaches a client unless a coach approves it.

## Layout

```
supabase/migrations/   0001–0009, applied in order (already applied to project thc-engine-dev)
supabase/seed/         reference data, starter foods and draft recipes, cleanup script for test data
web/                   static coach console (GitHub Pages ready); vendor/ holds supabase-js 2.119.2
tests/engine.test.js   10 calculation tests  (node tests/engine.test.js)
tests/rls_and_rules.sql  30 access and safety-rule tests (run as project owner)
tests/ui/smoke.py      opens every screen as coach and as admin; fails on any JS error
docs/                  compliance register, team placeholders, open questions
```

## Run it

1. **Supabase project:** `thc-engine-dev`, region ap-south-1 (Mumbai). Migrations and reference data are applied.
2. **Dashboard settings to change (cannot be set from code):**
   - Authentication → Sign In / Providers → turn **off** "Allow new users to sign up" (staff are invited).
   - Authentication → Passwords → turn **on** leaked-password protection; minimum length 10+.
   - Authentication → URL configuration → add the GitHub Pages URL.
3. **First admin:** invite Aditya from Authentication → Users → Invite. Then run once in the SQL editor:
   `update public.profiles set role = 'admin', full_name = 'Aditya …' where email = '…';`
   After that, roles are managed from Admin → People & roles.
4. **Food database:** sign in as admin → Admin → Food database → Load (6,311 foods).
5. **Host:** publish the `web/` folder with GitHub Pages. No build step.

## Data sources

Every figure links to a row in the `sources` table (shown in the app under Sources). Key ones: ICMR-NIN Nutrient Requirements 2020; FAO/WHO/UNU 2004; IFCT 2017; USDA SR28; 2013 AHA/ACC/TOS obesity guideline; NHLBI 1998; WHO 2004 and Misra 2009 (Asian Indian BMI); 2024 Adult Compendium of Physical Activities; WHO 2020 physical activity guidelines; DPDP Act 2023 and Rules 2025.

General wellness coaching tool. Not medical advice, diagnosis or treatment.
