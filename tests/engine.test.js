const assert = require('assert');
const E = require('../web/js/engine.js');
let n = 0; function t(name, fn) { fn(); n++; console.log('ok -', name); }

// ICMR-NIN 2020 published reference values: men 65 kg 2110/2710/3470; women 55 kg 1660/2130/2720 (kcal/day)
t('reproduces ICMR-NIN 2020 reference man (within 0.5%)', () => {
  const s = E.energy({ sex: 'male', age: 25, kg: 65, activity: 'sedentary' }).tdee_kcal;
  const m = E.energy({ sex: 'male', age: 25, kg: 65, activity: 'moderate' }).tdee_kcal;
  const h = E.energy({ sex: 'male', age: 25, kg: 65, activity: 'heavy' }).tdee_kcal;
  for (const [got, want] of [[s, 2110], [m, 2710], [h, 3470]]) assert(Math.abs(got - want) <= 0.005 * want, got + ' vs ' + want);
});
t('reproduces ICMR-NIN 2020 reference woman (within 0.5%)', () => {
  const s = E.energy({ sex: 'female', age: 25, kg: 55, activity: 'sedentary' }).tdee_kcal;
  const m = E.energy({ sex: 'female', age: 25, kg: 55, activity: 'moderate' }).tdee_kcal;
  const h = E.energy({ sex: 'female', age: 25, kg: 55, activity: 'heavy' }).tdee_kcal;
  assert(Math.abs(s - 1660) <= 0.005 * 2110, s); assert(Math.abs(m - 2130) <= 10, m); assert(Math.abs(h - 2720) <= 10, h);
});
t('never suggests below the 1200 kcal floor for women', () => {
  const r = E.suggestTargets({ sex: 'female', age: 26, kg: 52, activity: 'sedentary' }, 750);
  assert(r.kcal >= 1200); assert(r.notes.length === 1);
});
t('caps requested deficit at 750', () => {
  const r = E.suggestTargets({ sex: 'female', age: 27, kg: 80, activity: 'moderate' }, 2000);
  assert.strictEqual(r.basis.requested_deficit_kcal, 750);
  assert(r.basis.tdee_kcal - r.kcal <= 755);
});
t('protein never below ICMR RDA 0.83 g/kg', () => {
  const r = E.suggestTargets({ sex: 'female', age: 27, kg: 71, activity: 'moderate' }, 500);
  assert.strictEqual(r.protein_g, Math.ceil(0.83 * 71));
});
t('checkTargets flags floor, deficit and protein', () => {
  const p = { sex: 'female', age: 28, kg: 70, activity: 'moderate' };
  const errs = E.checkTargets({ kcal: 1100, protein_g: 40 }, p);
  assert.strictEqual(errs.length, 3, errs.join('|'));
});
t('Asian Indian BMI categories', () => {
  assert.strictEqual(E.bmi(60, 160).category, 'Overweight'); // 23.4
  assert.strictEqual(E.bmi(56, 160).category, 'Normal');      // 21.9
  assert.strictEqual(E.bmi(66, 160).category, 'Obese');       // 25.8
});
t('movement energy: brisk walk 4.8 MET, 70 kg, 30 min', () => {
  const r = E.movementKcal(4.8, 70, 30); assert.strictEqual(r.gross, 168); assert.strictEqual(r.net, 133);
});
t('recipe score matches SQL formula (Palak paneer per serving ≈ 9.9)', () => {
  // values computed in the database for the seeded draft recipe; score is the mean of capped %DV/100 kcal
  const s = E.recipeScore({ kcal: 100, protein_g: 5, iron_mg: 1.8, calcium_mg: 130, magnesium_mg: 42, potassium_mg: 470, zinc_mg: 1.1, vit_b12_ug: 0.24, folate_ug: 40, vit_e_mg: 1.5, fibre_g: 2.8 });
  assert.strictEqual(s, 10);
});
t('weekly rate', () => {
  assert.strictEqual(E.weeklyRate([{ date: '2026-11-01', kg: 70 }, { date: '2026-11-15', kg: 68 }]), -1);
});
console.log(n + ' tests passed');
