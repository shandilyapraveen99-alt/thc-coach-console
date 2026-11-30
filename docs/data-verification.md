# Food data verification — 30 Nov 2026

**Source of truth:** Longvah T, Ananthan R, Bhaskarachary K, Venkaiah K. *Indian Food Composition Tables 2017.* ICMR–National Institute of Nutrition, Hyderabad (https://www.nin.res.in/ebooks/IFCT2017.pdf). 528 key foods, 542 table entries, values per 100 g raw edible portion.

## What was checked

| Check | Coverage | Result |
|---|---|---|
| Table 1 proximates (protein, fat, dietary fibre, available carbohydrate, energy kJ) against the published PDF | 436 entries (groups A–O, Q, R, S) + 8 marine fish spot-checked (group P) | 2 errors in our data, now corrected |
| Table 5 minerals (calcium, iron, magnesium, potassium, sodium, zinc) against the published PDF | 16 foods used in the starter recipes | All match |
| Independent second extraction of IFCT 2017 (npm package `@ifct2017/compositions`) | All 542 entries, 13 nutrients | Matches our data except the 2 errors above (same upstream error) |

## Corrections made

| Code | Food | Was | Now (as printed) |
|---|---|---|---|
| L003 | Paneer | fat 14.78 g, carbohydrate 12.41 g, 258 kcal | fat 24.78 g, carbohydrate 2.41 g, 1278 kJ (305 kcal) |
| E033 | Lemon juice | carbohydrate 0 g | carbohydrate 6.97 g |

## Published values that look wrong (kept as published, flagged in the app)

- **N001 Chicken, poultry, leg, skinless:** printed energy 1605 kJ; the printed protein (19.44 g) and fat (12.64 g) give about 798 kJ with IFCT's own conversion factors. Probably a printing error. The two starter recipes using it stay unapproved; use N002 (thigh) or N003 (breast) until NIN confirms. Worth reporting to ifct2017@gmail.com.
- 12 other entries (mainly whole spices, lemon juice, crab) differ from the factor calculation by more than 15%; for spices this is expected (fibre and organic acids). They are flagged "verify" but used as published.

## Not from IFCT

- **Oils and ghee (T001–T014):** IFCT Table 1 gives no energy for these; energy is derived as 100 g fat × 37 kJ/g and labelled so.
- **USDA SR Legacy (5,769 foods):** used only where IFCT has no equivalent (e.g. curd/yogurt); every row is labelled "not an Indian source".
- **Coverage gaps:** IFCT covers raw foods only. Cooked dishes, packaged foods and many regional items are not in it; recipes are built from raw ingredients, and cooking losses are not modelled.

## Licence

IFCT 2017's copyright page encourages use with acknowledgement but restricts reproduction. Commercial-use permission from ICMR-NIN is being requested; until then the data is used for testing only.
