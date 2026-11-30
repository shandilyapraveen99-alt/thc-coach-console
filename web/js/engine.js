/* THC Engine — calculation rules. Every number cites a source id in the `sources` table.
   The database repeats the safety checks (targets trigger), so the browser can never bypass them. */
(function (root) {
  'use strict';

  var SAFETY = {
    floorKcal: { female: 1200, male: 1500 },   // AHA_ACC_TOS_2013 lower bounds of low-calorie diet ranges
    maxDeficit: 750,                           // AHA_ACC_TOS_2013: 500–750 kcal/d deficit
    proteinRdaPerKg: 0.83,                     // ICMR_NIN_2020 RDA, healthy adults
    rapidLossKgPerWeek: 1.0                    // NHLBI_1998: ~0.5–1 kg/week
  };

  // ICMR_NIN_2020: BMR from FAO_WHO_UNU_2004 equations, reduced 10% (men) / 9% (women).
  var BMR_REDUCTION = { male: 0.10, female: 0.09 };
  var PAL = { sedentary: 1.4, moderate: 1.8, heavy: 2.3 };
  var PAL_LABEL = { sedentary: 'Sedentary (1.4)', moderate: 'Moderately active (1.8)', heavy: 'Heavy activity (2.3)' };

  // FAO/WHO/UNU 2004, Table 5.2 (kcal/day, weight in kg)
  function bmrFao(sex, age, kg) {
    if (sex === 'male') {
      if (age < 30) return 15.057 * kg + 692.2;
      if (age < 60) return 11.472 * kg + 873.1;
      return 11.711 * kg + 587.7;
    }
    if (age < 30) return 14.818 * kg + 486.6;
    if (age < 60) return 8.126 * kg + 845.6;
    return 9.082 * kg + 658.5;
  }

  function energy(p) {
    if (!p || !p.sex || !p.age || !p.kg || !PAL[p.activity]) return null;
    var fao = bmrFao(p.sex, p.age, p.kg);
    var bmr = fao * (1 - BMR_REDUCTION[p.sex]);
    return {
      bmr_fao_kcal: round(fao), bmr_kcal: round(bmr), pal: PAL[p.activity], tdee_kcal: round(bmr * PAL[p.activity]),
      method: 'ICMR-NIN 2020: BMR (FAO/WHO/UNU 2004) × ' + (1 - BMR_REDUCTION[p.sex]) + ' × PAL',
      sources: ['ICMR_NIN_2020', 'FAO_WHO_UNU_2004']
    };
  }

  // Suggest targets inside the safety limits. Coach confirms or edits; DB re-checks.
  function suggestTargets(p, deficitKcal) {
    var e = energy(p); if (!e) return null;
    var floor = SAFETY.floorKcal[p.sex];
    var d = Math.max(0, Math.min(SAFETY.maxDeficit, deficitKcal || 0));
    var kcal = Math.max(floor, roundTo(e.tdee_kcal - d, 10));
    var protein = Math.ceil(SAFETY.proteinRdaPerKg * p.kg);
    var notes = [];
    if (e.tdee_kcal - d < floor) notes.push('Raised to the ' + floor + ' kcal/day safety floor; effective deficit is ' + Math.max(0, e.tdee_kcal - floor) + ' kcal/day.');
    return {
      kcal: kcal, protein_g: protein, deficit_kcal: Math.max(0, e.tdee_kcal - kcal), notes: notes,
      basis: {
        inputs: { sex: p.sex, age: p.age, weight_kg: p.kg, height_cm: p.cm || null, activity: p.activity },
        bmr_fao_kcal: e.bmr_fao_kcal, bmr_kcal: e.bmr_kcal, pal: e.pal, tdee_kcal: e.tdee_kcal,
        method: e.method, requested_deficit_kcal: d, protein_rule: 'ICMR-NIN 2020 RDA 0.83 g/kg minimum',
        sources: ['ICMR_NIN_2020', 'FAO_WHO_UNU_2004', 'AHA_ACC_TOS_2013']
      }
    };
  }

  function checkTargets(t, p) {
    var errs = [];
    var e = energy(p);
    if (!e) return ['Intake needs sex at birth, age, weight and activity level.'];
    var floor = SAFETY.floorKcal[p.sex];
    if (t.kcal < floor) errs.push('Energy is below the ' + floor + ' kcal/day safety floor.');
    if (e.tdee_kcal - t.kcal > SAFETY.maxDeficit) errs.push('Deficit of ' + (e.tdee_kcal - t.kcal) + ' kcal/day is above the 750 kcal/day limit.');
    var pmin = Math.ceil(SAFETY.proteinRdaPerKg * p.kg);
    if (t.protein_g < pmin) errs.push('Protein is below the ICMR-NIN RDA of ' + pmin + ' g/day.');
    return errs;
  }

  // ASIAN_BMI_2004 / MISRA_2009 cut-offs for Asian Indians
  function bmi(kg, cm) {
    if (!kg || !cm) return null;
    var v = kg / Math.pow(cm / 100, 2), c;
    if (v < 18.5) c = 'Underweight'; else if (v < 23) c = 'Normal'; else if (v < 25) c = 'Overweight'; else c = 'Obese';
    return { value: Math.round(v * 10) / 10, category: c, sources: ['MISRA_2009', 'ASIAN_BMI_2004'] };
  }

  // COMPENDIUM_2024: kcal ≈ MET × kg × hours; net = (MET − 1) × kg × hours
  function movementKcal(met, kg, minutes) {
    if (!met || !kg || !minutes) return null;
    return { gross: Math.round(met * kg * minutes / 60), net: Math.round(Math.max(met - 1, 0) * kg * minutes / 60) };
  }

  // SCORE_METHOD_V1 (recipes only). Mirrors public.compute_recipe().
  var DV = { protein_g: 50, iron_mg: 18, calcium_mg: 1300, magnesium_mg: 420, potassium_mg: 4700, zinc_mg: 11, vit_b12_ug: 2.4, folate_ug: 400, vit_e_mg: 15, fibre_g: 28 };
  function recipeScore(n) {
    if (!n || !n.kcal) return null;
    var s = 0;
    Object.keys(DV).forEach(function (k) { s += Math.min(100, (n[k] || 0) / DV[k] * 100 / n.kcal * 100); });
    return Math.round(s / 10 * 10) / 10;
  }

  function weeklyRate(points) { // points: [{date:'YYYY-MM-DD', kg}] any order
    var p = points.filter(function (x) { return x.kg != null; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (p.length < 2) return null;
    var a = p[0], b = p[p.length - 1], days = (Date.parse(b.date) - Date.parse(a.date)) / 864e5;
    if (days < 7) return null;
    return Math.round((b.kg - a.kg) / (days / 7) * 100) / 100;
  }

  function round(x) { return Math.round(x); }
  function roundTo(x, n) { return Math.round(x / n) * n; }

  var api = { SAFETY: SAFETY, PAL: PAL, PAL_LABEL: PAL_LABEL, bmrFao: bmrFao, energy: energy, suggestTargets: suggestTargets,
    checkTargets: checkTargets, bmi: bmi, movementKcal: movementKcal, recipeScore: recipeScore, weeklyRate: weeklyRate, DV: DV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
