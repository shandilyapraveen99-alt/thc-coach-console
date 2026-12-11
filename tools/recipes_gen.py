#!/usr/bin/env python3
"""Recipe library generator.
Each recipe is one serving (one plate / one portion), raw ingredient weights in grams.
Nutrition is NOT stored here: the database computes it from IFCT 2017 (and USDA where IFCT has no entry).
Output: web/data/recipes.json  (loaded from Admin -> Recipe library; every recipe arrives as 'Not reviewed').
"""
import json, os, sys

F = dict(
    atta='IA019', maida='IA018', suji='IA022', rice='IA015', brown_rice='IA013', parboiled='IA014', poha='IA011', murmura='IA012',
    vermicelli='IA024', ragi='IA010', jowar='IA005', bajra='IA003', makki='IA006', quinoa='IA009', barley='IA004', dalia='IA021',
    samai='IA016', kodo='IA017', amaranth='IA001', oats='U08120', besan='U16157', sabudana='U20068', makhana='U12013',
    bread_ww='U18075', bread_w='U18069', bread_mg='U28397', pasta='U20420', rice_noodles='U20134', pita='U18042', tortilla='U18970', couscous='U20028',
    chana_dal='IB001', kala_chana='IB002', urad='IB003', urad_whole='IB004', lobia='IB005', moong_dal='IB010', moong='IB011', kulthi='IB012',
    masoor='IB013', masoor_whole='IB014', moth='IB016', peas_dry='IB017', rajma='IB020', toor='IB021', soya='IB024', soya_chunks='U16117',
    spinach='IC033', methi='IC020', bathua='IC008', sarson='IC026', cabbage='IC015', amaranth_leaves='IC002', moringa_leaves='IC019', arbi_leaves='IC018',
    lettuce='IC025', ash_gourd='ID001', lauki='ID007', brinjal='ID031', capsicum='ID033', red_capsicum='ID034', cauli='ID036', cucumber='ID043', drumstick='ID046',
    beans='ID049', bhindi='ID056', raw_mango='ID057', peas='ID061', raw_banana='ID063', pumpkin='ID066', turai='ID068', tinda='ID073', tomato='ID076',
    parwal='ID060', karela='ID004', gawar='ID039', raw_jackfruit='ID051', raw_papaya='ID059', spring_onion='ID058', baby_corn='ID042', zucchini='ID077',
    banana_flower='ID062', banana_stem='ID064', snake_gourd='ID070', kovai='ID055', bamboo='ID002', celery='ID037',
    beetroot='IF001', carrot='IF002', arbi='IF004', lotus_root='IF005', potato='IF006', radish='IF010', sweet_potato='IF013', tapioca='IF015', yam='IF017',
    mushroom='IJ001', corn='IA008', broccoli='U11090', sprouts='U11043',
    chilli='IG008', coriander='IG009', curry_leaves='IG010', garlic='IG011', ginger='IG014', mint='IG016', onion='IG017', shallot='IG018', hing='IG019',
    cardamom='IG020', red_chilli='IG022', clove='IG023', dhania='IG024', cumin='IG025', methi_seed='IG026', pepper='IG031', poppy='IG032', turmeric='IG033',
    ajwain='IG029', mustard='IH013', sesame='IH011', salt='U02047', tamarind='IE064', lemon='IE033', jaggery='II001', sugar='U19335', honey='U19296',
    almond='IH001', cashew='IH005', coconut='IH007', dry_coconut='IH006', peanut='IH012', flax='IH014', walnut='IH021', pistachio='IH018', chia='U12006',
    pumpkin_seed='U12014', raisin='IE057', dates='IE017',
    apple='IE001', banana='IE012', guava='IE028', orange='IE047', papaya='IE049', pomegranate='IE055', mango='IE039', watermelon='IE065', muskmelon='IE045',
    pineapple='IE053', pear='IE051', grapes='IE026', chikoo='IE060', strawberry='IE063', amla='IE021',
    coconut_water='IK002', milk='IL002', toned_milk='U01082', curd='U01116', lowfat_curd='U01117', paneer='IL003', khoa='IL004', butter='U01001', cheese='U01028', cream='U01053',
    buttermilk='U01088',
    egg='IM001', egg_white='IM002', chicken='IN003', chicken_thigh='IN002', mutton='IO003', liver='IN005', rohu='IS006', pomfret='IP057', surmai='IP087',
    mackerel='IP034', sardine='IP071', hilsa='IP017', prawns='IS008', crab='IQ001', pork='IO049', salmon='IP068', tuna='IP084', karimeen='IP026',
    bombay_duck='IP007', catla='IS002', basa='IS005',
    oil='IT012', mustard_oil='IT006', coconut_oil='IT001', ghee='IT013', groundnut_oil='IT005', sesame_oil='IT004', olive_oil='U04053',
    soy_sauce='U16123', vinegar='U02048', cornflour='U20027', ketchup='U11935', tofu='U16126', peanut_butter='U16098', hummus='U16137',
    tea='U14544', coffee='U14180', cocoa='U19165', whey='U14066', coconut_milk='U12117', tomato_sauce='U11549', tahini='U12166', olives='U09193',
    dark_choc='U19903',
)
S = dict(W='on_waking', B='breakfast', M='mid_morning', L='lunch', E='evening_snack', D='dinner', N='before_bed', P='pre_workout', Q='post_workout', T='travel')

R = []
def r(name, cuisine, slots, prep, ing, steps):
    R.append(dict(name=name, cuisine=cuisine, slots=[S[c] for c in slots], prep=prep,
                  ing=[(a.split(':')[0], float(a.split(':')[1])) for a in ing.split()], steps=[s.strip() for s in steps.split('|') if s.strip()]))

# Common tempering blocks (grams for one serving)
T_N = 'cumin:1 turmeric:0.5 red_chilli:0.5 salt:2'                       # north
T_S = 'mustard:1 curry_leaves:2 hing:0.1 salt:2'                          # south
GM = 'dhania:1 clove:0.2 cardamom:0.2 pepper:0.3'                         # garam masala, approximated by its whole spices

# ---------------- North Indian / Punjabi ----------------
r('Dal tadka with jeera rice', 'North Indian', 'LD', 'Pressure-cooked', f'toor:40 rice:50 onion:30 tomato:40 garlic:3 ginger:3 chilli:2 ghee:7 coriander:3 {T_N}', 'Pressure-cook dal with turmeric; temper ghee with cumin, onion, garlic and tomato and stir in.|Cook rice with cumin; serve with the dal and coriander.')
r('Rajma chawal', 'Punjabi', 'LD', 'Pressure-cooked', f'rajma:45 rice:50 onion:40 tomato:60 ginger:3 garlic:3 oil:7 {T_N} {GM}', 'Soak rajma overnight and pressure-cook until soft.|Cook onion, ginger-garlic, tomato and spices; simmer with rajma; serve over rice.')
r('Chole with 2 phulkas', 'Punjabi', 'LD', 'Pressure-cooked', f'kala_chana:50 atta:60 onion:40 tomato:60 ginger:3 garlic:3 oil:7 tea:50 {T_N} {GM}', 'Pressure-cook soaked chana with a tea bag for colour.|Simmer in onion-tomato masala; serve with phulkas.')
r('Palak paneer with 2 phulkas', 'Punjabi', 'LD', 'Sautéed', f'spinach:150 paneer:60 atta:60 onion:30 tomato:30 garlic:3 ginger:3 oil:6 {T_N}', 'Blanch and purée spinach.|Cook masala, add purée and paneer; serve with phulkas.')
r('Sarson ka saag with makki roti', 'Punjabi', 'LD', 'Slow-cooked', f'sarson:150 spinach:60 bathua:30 makki:60 ghee:8 garlic:4 ginger:3 chilli:2 onion:20 salt:2', 'Cook greens until soft, mash with a little makki flour.|Temper with ghee, garlic and onion; serve with makki roti.')
r('Kadhi chawal', 'Punjabi', 'LD', 'Simmered', f'curd:120 besan:20 rice:50 onion:20 oil:6 methi_seed:0.5 {T_N}', 'Whisk curd with besan and water; simmer 20 minutes.|Temper with cumin and methi seeds; serve with rice.')
r('Aloo gobi with 2 phulkas', 'North Indian', 'LD', 'Stir-fried', f'cauli:120 potato:60 atta:60 onion:20 tomato:30 ginger:3 oil:7 coriander:3 {T_N}', 'Stir-fry cauliflower and potato with spices until tender.|Finish with coriander; serve with phulkas.')
r('Baingan bharta with bajra roti', 'North Indian', 'LD', 'Roasted', f'brinjal:200 bajra:60 onion:40 tomato:50 garlic:4 chilli:2 mustard_oil:7 coriander:3 salt:2', 'Roast brinjal over flame, peel and mash.|Cook with onion, garlic and tomato; serve with bajra roti.')
r('Mixed dal with brown rice', 'North Indian', 'LD', 'Pressure-cooked', f'moong_dal:20 masoor:20 brown_rice:50 tomato:40 onion:30 ghee:6 garlic:3 {T_N}', 'Pressure-cook dals with tomato and turmeric.|Temper and serve with brown rice.')
r('Matar paneer with 2 phulkas', 'North Indian', 'LD', 'Simmered', f'paneer:60 peas:60 atta:60 onion:40 tomato:60 cashew:5 oil:6 {T_N} {GM}', 'Cook onion-tomato-cashew masala and blend.|Add peas and paneer, simmer; serve with phulkas.')
r('Lauki chana dal with 2 phulkas', 'North Indian', 'LD', 'Pressure-cooked', f'chana_dal:35 lauki:150 atta:60 tomato:40 ghee:5 {T_N}', 'Pressure-cook chana dal with lauki and turmeric.|Temper with cumin; serve with phulkas.')
r('Bhindi masala with dal and phulka', 'North Indian', 'LD', 'Stir-fried', f'bhindi:120 moong_dal:25 atta:40 onion:40 tomato:30 oil:8 {T_N}', 'Stir-fry bhindi with onion and spices until crisp.|Serve with plain moong dal and a phulka.')
r('Tandoori chicken with salad and phulka', 'Punjabi', 'LD', 'Grilled', f'chicken:150 curd:40 lemon:10 ginger:4 garlic:4 atta:40 cucumber:60 onion:30 oil:4 red_chilli:1 salt:2 {GM}', 'Marinate chicken in curd, lemon and spices for 2 hours.|Grill or bake at 220 °C; serve with salad and phulka.')
r('Chicken curry with jeera rice', 'North Indian', 'LD', 'Simmered', f'chicken_thigh:130 rice:50 onion:50 tomato:60 curd:30 ginger:4 garlic:4 oil:8 {T_N} {GM}', 'Brown onion, add ginger-garlic, tomato and spices.|Add chicken and curd, simmer until cooked; serve with jeera rice.')
r('Egg curry with 2 phulkas', 'North Indian', 'LD', 'Simmered', f'egg:100 atta:60 onion:50 tomato:60 ginger:3 garlic:3 oil:7 {T_N} {GM}', 'Boil eggs; cook onion-tomato masala.|Simmer eggs in masala; serve with phulkas.')
r('Mutton rogan josh with rice', 'Kashmiri', 'LD', 'Slow-cooked', f'mutton:120 rice:50 curd:40 onion:30 ginger:4 garlic:3 mustard_oil:8 red_chilli:2 salt:2 {GM}', 'Sear mutton with whole spices, add curd and Kashmiri chilli.|Slow-cook until tender; serve with rice.')
r('Paneer tikka with mint chutney', 'Punjabi', 'ELD', 'Grilled', f'paneer:80 capsicum:40 onion:40 curd:30 mint:10 lemon:5 oil:3 red_chilli:0.5 salt:1.5', 'Marinate paneer and vegetables in spiced curd.|Grill on skewers; serve with mint-curd chutney.')
r('Aloo paratha with curd', 'Punjabi', 'B', 'Pan-cooked', f'atta:70 potato:80 curd:100 ghee:6 chilli:2 coriander:3 ajwain:0.5 salt:2', 'Fill atta dough with spiced mashed potato and roll.|Cook on tawa with a little ghee; serve with curd.')
r('Paneer paratha with curd', 'Punjabi', 'B', 'Pan-cooked', f'atta:70 paneer:50 curd:100 ghee:5 chilli:2 coriander:3 salt:2', 'Fill dough with crumbled spiced paneer.|Cook on tawa; serve with curd.')
r('Methi thepla-style paratha with curd', 'North Indian', 'BT', 'Pan-cooked', f'atta:60 besan:10 methi:30 curd:80 oil:5 {T_N}', 'Knead atta, besan and methi with spices.|Roll thin and cook on tawa; serve with curd.')
r('Moong dal chilla with mint chutney', 'North Indian', 'BE', 'Pan-cooked', f'moong_dal:50 onion:20 tomato:20 chilli:2 ginger:3 coriander:3 oil:5 mint:5 curd:30 salt:1.5', 'Soak and grind moong dal; mix in chopped vegetables.|Spread thin on tawa and cook both sides.')
r('Besan chilla with curd', 'North Indian', 'BE', 'Pan-cooked', f'besan:45 onion:20 tomato:20 spinach:20 oil:5 curd:80 ajwain:0.3 salt:1.5', 'Whisk besan batter with chopped vegetables.|Cook thin chillas on tawa; serve with curd.')
r('Rajma salad bowl', 'North Indian', 'LT', 'Assembled', 'rajma:40 cucumber:60 tomato:60 onion:30 corn:40 lemon:10 coriander:5 olive_oil:5 salt:1.5', 'Cook rajma until soft and cool.|Toss with vegetables, lemon and oil.')
r('Dal makhani with 2 phulkas', 'Punjabi', 'LD', 'Slow-cooked', f'urad_whole:35 rajma:10 atta:60 tomato:60 butter:6 cream:10 ginger:3 garlic:3 {T_N}', 'Slow-cook soaked urad and rajma until creamy.|Add tomato, butter and a little cream; serve with phulkas.')
r('Chicken tikka salad', 'Punjabi', 'LD', 'Grilled', f'chicken:140 curd:40 lettuce:60 cucumber:60 tomato:60 onion:30 lemon:10 olive_oil:5 red_chilli:1 salt:2', 'Grill marinated chicken tikka.|Slice over salad with lemon dressing.')
r('Veg pulao with raita', 'North Indian', 'LD', 'One-pot', f'rice:60 peas:30 carrot:30 beans:30 onion:30 curd:100 cucumber:30 ghee:6 salt:2 {GM}', 'Sauté whole spices and vegetables, add rice and water and cook.|Serve with cucumber raita.')
r('Kala chana chaat', 'North Indian', 'ET', 'Assembled', 'kala_chana:40 onion:20 tomato:30 cucumber:30 lemon:8 coriander:3 chilli:1 salt:1', 'Boil soaked chana until tender.|Toss with vegetables, lemon and chaat spices.')
r('Sprouts chaat', 'North Indian', 'MET', 'Assembled', 'sprouts:100 onion:20 tomato:30 cucumber:30 pomegranate:20 lemon:8 coriander:3 salt:1', 'Steam sprouts lightly.|Toss with vegetables, pomegranate and lemon.')
r('Lassi, plain', 'Punjabi', 'MQ', 'Blended', 'curd:200 sugar:5 cardamom:0.2', 'Blend curd with water, sugar and cardamom.')
r('Masala chaas', 'North Indian', 'MEL', 'Blended', 'buttermilk:250 cumin:0.5 mint:2 coriander:2 salt:1', 'Whisk buttermilk with roasted cumin, mint and salt.')
r('Masala chai with 2 marie-style biscuits', 'North Indian', 'WE', 'Brewed', 'milk:100 tea:150 sugar:5 ginger:2 cardamom:0.2 maida:15', 'Boil tea with ginger and cardamom; add milk and sugar.|Serve with a small biscuit portion.')
r('Mushroom matar with 2 phulkas', 'North Indian', 'LD', 'Simmered', f'mushroom:120 peas:50 atta:60 onion:40 tomato:60 oil:7 {T_N} {GM}', 'Cook onion-tomato masala.|Add mushroom and peas, simmer; serve with phulkas.')
r('Soya chunk curry with rice', 'North Indian', 'LD', 'Simmered', f'soya_chunks:35 rice:50 onion:40 tomato:60 ginger:3 garlic:3 oil:6 {T_N} {GM}', 'Soak soya chunks in hot water and squeeze.|Simmer in onion-tomato masala; serve with rice.')
r('Tofu bhurji with multigrain toast', 'Continental-Indian', 'BD', 'Stir-fried', f'tofu:150 bread_mg:50 onion:30 tomato:40 capsicum:30 oil:5 {T_N}', 'Crumble tofu and scramble with masala.|Serve with toast.')

# ---------------- Mughlai / Awadhi / Hyderabadi ----------------
r('Chicken biryani (home-style)', 'Hyderabadi', 'LD', 'Dum-cooked', f'rice:70 chicken_thigh:120 curd:50 onion:50 mint:5 ghee:8 ginger:4 garlic:4 salt:2 {GM}', 'Marinate chicken in curd and spices; layer with par-boiled rice and fried onion.|Seal and cook on low heat 25 minutes.')
r('Veg biryani with raita', 'Hyderabadi', 'LD', 'Dum-cooked', f'rice:70 carrot:30 beans:30 peas:30 cauli:40 curd:100 onion:40 mint:5 ghee:7 salt:2 {GM}', 'Layer spiced vegetables with par-boiled rice.|Dum-cook 20 minutes; serve with raita.')
r('Mutton biryani (home-style)', 'Hyderabadi', 'LD', 'Dum-cooked', f'rice:70 mutton:110 curd:50 onion:50 mint:5 ghee:8 ginger:4 garlic:4 salt:2 {GM}', 'Marinate mutton overnight and pre-cook until tender.|Layer with rice and dum-cook.')
r('Egg biryani', 'Hyderabadi', 'LD', 'Dum-cooked', f'rice:70 egg:100 onion:50 tomato:40 curd:40 mint:5 oil:7 salt:2 {GM}', 'Make masala, add boiled eggs.|Layer with rice and dum-cook.')
r('Chicken korma with phulka', 'Mughlai', 'LD', 'Simmered', f'chicken_thigh:130 atta:40 curd:50 onion:50 cashew:8 ghee:7 salt:2 {GM}', 'Cook chicken with fried-onion and cashew paste and curd.|Simmer until rich; serve with phulka.')
r('Paneer korma with phulka', 'Mughlai', 'LD', 'Simmered', f'paneer:70 atta:40 curd:50 onion:40 cashew:8 oil:6 salt:2 {GM}', 'Simmer paneer in cashew-onion-curd gravy.|Serve with phulka.')
r('Galouti-style chicken kebab with mint chutney', 'Awadhi', 'ED', 'Pan-cooked', f'chicken:120 besan:10 onion:20 ginger:4 garlic:4 mint:10 curd:30 ghee:5 salt:1.5 {GM}', 'Mince chicken with spices and roasted besan; shape patties.|Pan-sear in a little ghee; serve with mint chutney.')
r('Haleem (lean)', 'Hyderabadi', 'LD', 'Slow-cooked', f'mutton:80 dalia:40 chana_dal:15 masoor:10 onion:30 ghee:6 ginger:4 garlic:4 salt:2 {GM}', 'Slow-cook mutton with broken wheat and lentils.|Mash smooth; top with fried onion.')
r('Mirchi ka salan with rice', 'Hyderabadi', 'LD', 'Simmered', 'chilli:40 peanut:15 sesame:5 dry_coconut:8 tamarind:5 onion:30 rice:60 oil:7 cumin:1 salt:2', 'Roast peanuts, sesame and coconut and grind.|Simmer chillies in the paste with tamarind; serve with rice.')
r('Double ka meetha (small)', 'Hyderabadi', 'E', 'Baked', 'bread_w:30 milk:100 sugar:10 ghee:4 almond:4 cardamom:0.2', 'Toast bread in ghee.|Soak in sweetened cardamom milk; top with almonds.')
r('Murgh malai tikka', 'Mughlai', 'ED', 'Grilled', 'chicken:140 curd:30 cream:10 cheese:10 ginger:3 garlic:3 cardamom:0.3 salt:1.5', 'Marinate chicken in curd, cream and cheese.|Grill until lightly charred.')
r('Shahi paneer with phulka', 'Mughlai', 'LD', 'Simmered', f'paneer:70 atta:40 tomato:60 cashew:8 cream:10 onion:30 butter:5 salt:2 {GM}', 'Simmer paneer in tomato-cashew gravy.|Finish with a little cream; serve with phulka.')

# ---------------- Kashmiri ----------------
r('Kashmiri rajma with rice', 'Kashmiri', 'LD', 'Pressure-cooked', f'rajma:45 rice:50 tomato:40 ginger:3 mustard_oil:7 red_chilli:1.5 salt:2 {GM}', 'Cook rajma with dried ginger and fennel-style spices.|Simmer thick; serve with rice.')
r('Dum aloo Kashmiri with phulka', 'Kashmiri', 'LD', 'Simmered', f'potato:150 curd:60 atta:40 mustard_oil:8 ginger:3 red_chilli:1.5 salt:2 {GM}', 'Prick and fry baby potatoes lightly.|Simmer in spiced curd gravy; serve with phulka.')
r('Nadru (lotus stem) yakhni with rice', 'Kashmiri', 'LD', 'Simmered', 'lotus_root:120 curd:120 rice:50 ghee:6 cardamom:0.3 clove:0.2 ginger:2 salt:2', 'Boil lotus stem slices.|Simmer in cardamom-curd yakhni; serve with rice.')
r('Kahwa with almonds', 'Kashmiri', 'WN', 'Brewed', 'tea:200 almond:5 cardamom:0.3 honey:5', 'Brew green tea with cardamom.|Add slivered almonds and honey.')
r('Haak saag with rice', 'Kashmiri', 'LD', 'Simmered', 'sarson:180 rice:60 mustard_oil:6 garlic:3 chilli:2 hing:0.1 salt:2', 'Simmer whole collard leaves with mustard oil and garlic.|Serve with rice.')

# ---------------- Rajasthani ----------------
r('Dal baati (baked, light ghee)', 'Rajasthani', 'LD', 'Baked', f'atta:70 toor:20 moong_dal:15 chana_dal:10 ghee:10 tomato:30 {T_N}', 'Bake atta baatis until golden.|Serve with panchmel-style dal and a little ghee.')
r('Gatte ki sabzi with bajra roti', 'Rajasthani', 'LD', 'Simmered', f'besan:35 curd:80 bajra:50 oil:7 ajwain:0.3 {T_N}', 'Boil besan gatte, slice.|Simmer in spiced curd gravy; serve with bajra roti.')
r('Ker sangri-style beans with roti', 'Rajasthani', 'LD', 'Stir-fried', 'gawar:120 atta:60 oil:8 raw_mango:10 cumin:1 red_chilli:1 salt:2', 'Stir-fry cluster beans with dry mango and spices.|Serve with roti.')
r('Bajra khichdi with curd', 'Rajasthani', 'LD', 'Pressure-cooked', 'bajra:50 moong_dal:25 curd:100 ghee:6 cumin:1 hing:0.1 salt:2', 'Soak bajra overnight and pressure-cook with moong dal.|Temper with ghee and cumin; serve with curd.')
r('Papad ki sabzi with roti', 'Rajasthani', 'LD', 'Simmered', f'urad:20 curd:80 atta:60 oil:6 {T_N}', 'Simmer roasted papad pieces in spiced curd.|Serve with roti.')
r('Moong dal halwa (small)', 'Rajasthani', 'E', 'Pan-cooked', 'moong_dal:25 ghee:10 sugar:15 milk:40 almond:4', 'Roast ground moong dal in ghee until golden.|Add milk and sugar and cook until thick.')

# ---------------- Gujarati ----------------
r('Dhokla with green chutney', 'Gujarati', 'BET', 'Steamed', 'besan:50 curd:30 lemon:5 sugar:3 oil:4 mustard:1 curry_leaves:2 coriander:5 chilli:2 salt:1.5', 'Ferment besan batter with curd; steam 15 minutes.|Temper with mustard and curry leaves.')
r('Methi thepla with curd', 'Gujarati', 'BT', 'Pan-cooked', 'atta:60 methi:30 curd:80 oil:5 turmeric:0.5 sesame:2 salt:1.5', 'Knead atta with methi, curd and spices.|Roll thin and cook on tawa.')
r('Handvo (mixed dal and rice cake)', 'Gujarati', 'BE', 'Baked', 'rice:25 toor:10 chana_dal:10 urad:5 lauki:60 curd:30 oil:6 sesame:2 mustard:1 salt:1.5', 'Grind soaked rice and dals, ferment with curd and lauki.|Bake or pan-cook with a sesame tempering.')
r('Gujarati dal, rice and bhindi', 'Gujarati', 'LD', 'Pressure-cooked', 'toor:35 rice:50 bhindi:80 tomato:30 jaggery:4 lemon:5 ghee:5 oil:4 mustard:1 salt:2', 'Cook sweet-sour toor dal with jaggery and kokum-style lemon.|Serve with rice and bhindi sabzi.')
r('Undhiyu with roti', 'Gujarati', 'LD', 'Slow-cooked', 'beans:50 sweet_potato:50 potato:40 brinjal:40 yam:40 methi:15 besan:10 coconut:10 atta:50 oil:9 salt:2', 'Make methi muthiya; layer with winter vegetables and green masala.|Slow-cook until tender; serve with roti.')
r('Khandvi', 'Gujarati', 'ET', 'Steamed', 'besan:35 buttermilk:120 oil:4 mustard:1 sesame:2 coconut:5 salt:1.5', 'Cook besan with buttermilk to a smooth batter; spread thin and roll.|Temper with mustard and sesame.')
r('Sev tameta nu shaak with roti', 'Gujarati', 'LD', 'Simmered', 'tomato:150 besan:15 atta:60 oil:7 jaggery:3 mustard:1 salt:2', 'Simmer tomatoes with jaggery and spices.|Top with a little besan sev; serve with roti.')
r('Khichdi kadhi', 'Gujarati', 'LD', 'Pressure-cooked', 'rice:40 moong_dal:25 curd:100 besan:10 ghee:6 cumin:1 hing:0.1 salt:2', 'Cook moong-rice khichdi.|Serve with thin Gujarati kadhi.')
r('Khakhra with chai', 'Gujarati', 'WET', 'Roasted', 'atta:30 methi:5 oil:2 milk:80 tea:100 sugar:4', 'Roast thin khakhras until crisp.|Serve with tea.')

# ---------------- Maharashtrian ----------------
r('Kanda poha', 'Maharashtrian', 'B', 'Sautéed', f'poha:55 onion:40 peanut:10 potato:30 lemon:5 coriander:3 oil:6 {T_S} turmeric:0.5', 'Rinse poha; sauté onion, peanuts and potato with mustard and curry leaves.|Fold in poha and turmeric; finish with lemon.')
r('Upma with vegetables', 'South Indian', 'B', 'Sautéed', f'suji:55 onion:30 carrot:20 peas:20 beans:20 oil:6 urad:3 ginger:3 {T_S}', 'Roast semolina; temper mustard, urad dal and vegetables.|Add hot water and semolina; cook until fluffy.')
r('Misal pav (lighter)', 'Maharashtrian', 'BL', 'Simmered', 'moth:40 bread_w:50 onion:40 tomato:40 dry_coconut:5 oil:6 lemon:5 red_chilli:1 salt:2', 'Cook sprouted moth in spicy coconut gravy.|Top with onion; serve with one pav.')
r('Sabudana khichdi', 'Maharashtrian', 'B', 'Sautéed', 'sabudana:55 peanut:15 potato:40 ghee:6 cumin:1 chilli:2 lemon:5 salt:1.5', 'Soak sabudana; toss with crushed peanuts.|Sauté with cumin, chilli and potato until translucent.')
r('Thalipeeth with curd', 'Maharashtrian', 'B', 'Pan-cooked', 'jowar:25 bajra:15 besan:10 rice:10 onion:30 curd:80 oil:5 cumin:1 coriander:3 salt:1.5', 'Mix multigrain flour with onion and spices.|Pat thin on tawa and cook; serve with curd.')
r('Pithla bhakri', 'Maharashtrian', 'LD', 'Pan-cooked', 'besan:35 jowar:60 onion:30 garlic:3 oil:6 chilli:2 mustard:1 salt:2', 'Cook besan with water, garlic and chilli into a thick pithla.|Serve with jowar bhakri.')
r('Varan bhaat with lemon', 'Maharashtrian', 'LD', 'Pressure-cooked', 'toor:35 rice:60 ghee:6 lemon:5 turmeric:0.5 hing:0.1 salt:2', 'Pressure-cook toor dal with turmeric and hing.|Serve with rice, ghee and lemon.')
r('Usal (sprouts curry) with bhakri', 'Maharashtrian', 'LD', 'Simmered', 'moong:40 jowar:50 onion:30 tomato:40 dry_coconut:5 oil:6 red_chilli:1 salt:2', 'Cook sprouted moong in coconut-onion masala.|Serve with jowar bhakri.')
r('Kothimbir vadi (steamed then pan-crisped)', 'Maharashtrian', 'ET', 'Steamed', 'besan:35 coriander:30 sesame:2 oil:5 chilli:2 salt:1.5', 'Steam coriander-besan roll, slice.|Pan-crisp with little oil.')
r('Bharli vangi with bhakri', 'Maharashtrian', 'LD', 'Simmered', 'brinjal:150 peanut:10 dry_coconut:8 sesame:3 jowar:50 onion:20 jaggery:3 oil:7 salt:2', 'Stuff small brinjals with peanut-coconut masala.|Cook covered; serve with bhakri.')
r('Solkadhi', 'Maharashtrian', 'LD', 'Blended', 'coconut_milk:80 lemon:5 garlic:1 chilli:1 salt:1', 'Mix coconut milk with kokum-style sourness, garlic and chilli.')

# ---------------- Goan / Konkan ----------------
r('Goan fish curry with rice', 'Goan', 'LD', 'Simmered', 'surmai:120 rice:60 coconut:25 tamarind:5 onion:20 red_chilli:2 coconut_oil:5 dhania:1 turmeric:0.5 salt:2', 'Grind coconut with red chillies and coriander.|Simmer fish in the curry with tamarind; serve with rice.')
r('Prawn balchão-style with rice', 'Goan', 'LD', 'Sautéed', 'prawns:120 rice:60 onion:40 tomato:40 vinegar:10 garlic:4 red_chilli:2 oil:6 salt:2', 'Cook prawns in spicy vinegar-garlic masala.|Serve with rice.')
r('Rava-fried pomfret with salad', 'Goan', 'LD', 'Pan-cooked', 'pomfret:150 suji:15 lemon:8 cucumber:60 onion:30 oil:7 red_chilli:1 turmeric:0.5 salt:2', 'Marinate pomfret, coat with semolina.|Shallow-fry with little oil; serve with salad.')
r('Chicken xacuti with rice', 'Goan', 'LD', 'Simmered', f'chicken_thigh:130 rice:50 coconut:20 onion:40 poppy:2 oil:7 salt:2 {GM}', 'Roast coconut and spices, grind.|Simmer chicken in the masala; serve with rice.')
r('Kokum-style mackerel curry with rice', 'Goan', 'LD', 'Simmered', 'mackerel:130 rice:60 coconut:20 tamarind:5 red_chilli:2 coconut_oil:5 turmeric:0.5 salt:2', 'Simmer mackerel in coconut-chilli curry.|Serve with rice.')

# ---------------- Parsi / Sindhi ----------------
r('Dhansak with brown rice', 'Parsi', 'LD', 'Pressure-cooked', f'toor:25 masoor:15 mutton:70 pumpkin:50 brinjal:40 methi:10 brown_rice:50 tomato:40 oil:6 salt:2 {GM}', 'Pressure-cook lentils, vegetables and mutton; mash.|Simmer with dhansak spices; serve with brown rice.')
r('Akuri on toast', 'Parsi', 'B', 'Scrambled', f'egg:110 bread_ww:50 onion:30 tomato:30 chilli:2 coriander:3 butter:5 {T_N}', 'Scramble eggs softly with onion, tomato and chilli.|Serve on toast.')
r('Patra ni machhi', 'Parsi', 'LD', 'Steamed', 'pomfret:140 coconut:20 coriander:15 mint:5 chilli:3 lemon:5 rice:50 salt:2', 'Coat fish in green coconut chutney, wrap and steam.|Serve with rice.')
r('Sindhi kadhi with rice', 'Sindhi', 'LD', 'Simmered', 'besan:25 drumstick:50 bhindi:40 potato:40 tomato:50 tamarind:4 rice:50 oil:6 methi_seed:0.5 salt:2', 'Roast besan, add tomato and water.|Simmer with vegetables and tamarind; serve with rice.')
r('Sai bhaji with rice', 'Sindhi', 'LD', 'Pressure-cooked', 'spinach:150 chana_dal:30 tomato:40 onion:30 rice:50 oil:6 garlic:3 salt:2', 'Pressure-cook spinach, dal and vegetables.|Mash and temper; serve with rice.')
r('Dal pakwan (baked pakwan)', 'Sindhi', 'B', 'Baked', 'chana_dal:40 maida:30 atta:20 oil:6 tamarind:3 onion:20 cumin:1 salt:2', 'Bake crisp pakwan.|Serve with spiced chana dal and tamarind.')

# ---------------- Bihari / UP ----------------
r('Litti chokha', 'Bihari', 'LD', 'Baked', 'atta:70 chana_dal:30 brinjal:80 tomato:60 potato:40 mustard_oil:6 garlic:3 ghee:4 salt:2', 'Fill atta balls with spiced sattu (roasted gram) and bake.|Serve with roasted brinjal-tomato-potato chokha.')
r('Sattu sharbat', 'Bihari', 'MPT', 'Blended', 'chana_dal:30 lemon:8 cumin:0.5 mint:2 salt:1', 'Whisk roasted gram flour with water, lemon and roasted cumin.')
r('Sattu paratha with curd', 'Bihari', 'BT', 'Pan-cooked', 'atta:60 chana_dal:30 onion:20 curd:80 mustard_oil:5 ajwain:0.3 chilli:2 salt:2', 'Fill dough with spiced sattu.|Cook on tawa; serve with curd.')
r('Dal pitha (steamed)', 'Bihari', 'BE', 'Steamed', 'rice:45 chana_dal:30 garlic:2 ghee:4 cumin:1 salt:1.5', 'Fill rice-flour dough with spiced chana dal paste.|Steam 15 minutes.')
r('Kathal (raw jackfruit) curry with roti', 'North Indian', 'LD', 'Simmered', f'raw_jackfruit:150 atta:60 onion:40 tomato:50 mustard_oil:7 {T_N} {GM}', 'Pressure-cook raw jackfruit pieces.|Simmer in onion-tomato masala; serve with roti.')

# ---------------- Bengali / Odia / Assamese & North-East ----------------
r('Macher jhol with rice', 'Bengali', 'LD', 'Simmered', 'rohu:130 rice:60 potato:40 tomato:30 mustard_oil:7 cumin:1 turmeric:0.5 ginger:3 salt:2', 'Sear fish lightly in mustard oil.|Simmer in a light cumin-ginger jhol with potato; serve with rice.')
r('Shorshe ilish (small) with rice', 'Bengali', 'LD', 'Steamed', 'hilsa:90 rice:60 mustard:8 mustard_oil:5 chilli:2 turmeric:0.5 salt:2', 'Coat hilsa with mustard paste and chilli.|Steam 15 minutes; serve with rice.')
r('Cholar dal with rice', 'Bengali', 'LD', 'Pressure-cooked', 'chana_dal:40 rice:50 coconut:10 raisin:4 ghee:5 cumin:1 turmeric:0.5 salt:2', 'Cook chana dal; temper with coconut, raisins and spices.|Serve with rice.')
r('Shukto with rice', 'Bengali', 'LD', 'Simmered', 'karela:30 raw_banana:40 brinjal:40 sweet_potato:30 drumstick:30 milk:40 mustard:3 ghee:5 rice:55 salt:2', 'Cook mixed vegetables with mustard-poppy paste.|Finish with milk and ghee; serve with rice.')
r('Chingri malai curry with rice', 'Bengali', 'LD', 'Simmered', 'prawns:120 coconut_milk:60 onion:30 rice:55 ghee:5 ginger:3 salt:2 cardamom:0.2', 'Sauté prawns, add onion paste.|Simmer in coconut milk; serve with rice.')
r('Mishti doi (small)', 'Bengali', 'E', 'Set', 'milk:120 jaggery:12', 'Reduce milk with jaggery, cool and set with culture.')
r('Dalma with rice', 'Odia', 'LD', 'Pressure-cooked', 'toor:35 pumpkin:50 raw_banana:40 papaya:30 rice:55 ghee:5 cumin:1 dry_coconut:5 salt:2', 'Pressure-cook toor dal with vegetables.|Temper with roasted cumin and coconut; serve with rice.')
r('Pakhala with fried vegetables (light)', 'Odia', 'L', 'Fermented', 'rice:60 curd:60 cucumber:40 brinjal:60 mustard_oil:5 curry_leaves:2 salt:2', 'Soak cooked rice in water with curd overnight.|Serve with roasted brinjal and cucumber.')
r('Chhena poda (small)', 'Odia', 'E', 'Baked', 'paneer:50 sugar:12 suji:5 ghee:3 cardamom:0.2', 'Knead chhena with sugar and semolina.|Bake until caramelised.')
r('Assamese masor tenga with rice', 'Assamese', 'LD', 'Simmered', 'rohu:130 tomato:80 lemon:8 rice:60 mustard_oil:6 turmeric:0.5 salt:2', 'Cook light sour fish curry with tomato and lemon.|Serve with rice.')
r('Khar with rice', 'Assamese', 'LD', 'Simmered', 'raw_papaya:120 moong_dal:20 rice:60 mustard_oil:5 garlic:2 salt:2', 'Cook raw papaya and dal with traditional khar.|Serve with rice.')
r('Naga-style pork with bamboo shoot (lean)', 'North-East', 'LD', 'Simmered', 'pork:110 bamboo:60 rice:60 ginger:4 garlic:4 chilli:3 salt:2', 'Simmer pork with bamboo shoot, ginger and chilli.|Serve with rice.')
r('Thukpa (chicken)', 'North-East', 'LD', 'Simmered', 'chicken:90 pasta:50 cabbage:40 carrot:30 spring_onion:10 garlic:3 ginger:3 soy_sauce:5 salt:1', 'Simmer chicken with garlic and ginger to a broth.|Add noodles and vegetables.')
r('Veg thukpa', 'North-East', 'LD', 'Simmered', 'pasta:55 tofu:60 cabbage:40 carrot:30 spinach:30 spring_onion:10 garlic:3 soy_sauce:5 salt:1', 'Make a ginger-garlic vegetable broth.|Add noodles, tofu and greens.')
r('Steamed chicken momos (6)', 'North-East', 'ELD', 'Steamed', 'maida:45 chicken:80 cabbage:30 onion:20 garlic:3 ginger:3 soy_sauce:3 oil:2 salt:1', 'Fill thin dough with minced chicken and vegetables.|Steam 10 minutes; serve with tomato chutney.')
r('Steamed veg momos (6)', 'North-East', 'EL', 'Steamed', 'maida:45 cabbage:50 carrot:30 paneer:20 onion:20 garlic:3 oil:3 salt:1', 'Fill dough with vegetables and paneer.|Steam 10 minutes.')
r('Eromba with rice', 'North-East', 'LD', 'Boiled', 'potato:50 beans:50 pumpkin:50 rice:60 chilli:4 salt:2', 'Boil vegetables and mash with roasted chilli.|Serve with rice.')

# ---------------- South Indian: Tamil / Chettinad ----------------
r('Idli sambar (3 idlis)', 'South Indian', 'BT', 'Steamed', f'parboiled:50 urad:15 toor:20 drumstick:30 pumpkin:30 tamarind:4 shallot:15 oil:4 {T_S} dhania:1', 'Steam fermented rice-urad batter into idlis.|Serve with vegetable sambar.')
r('Plain dosa with sambar and chutney', 'South Indian', 'BD', 'Pan-cooked', f'parboiled:55 urad:15 toor:15 coconut:15 chana_dal:5 tamarind:3 oil:6 {T_S}', 'Spread fermented batter thin on a hot tawa.|Serve with sambar and coconut chutney.')
r('Masala dosa', 'South Indian', 'BD', 'Pan-cooked', f'parboiled:55 urad:15 potato:80 onion:30 coconut:10 oil:8 {T_S} turmeric:0.5', 'Fill crisp dosa with spiced potato masala.|Serve with chutney.')
r('Rava dosa with chutney', 'South Indian', 'B', 'Pan-cooked', f'suji:30 rice:20 maida:10 onion:20 coconut:10 oil:7 pepper:0.5 {T_S}', 'Make thin rava batter.|Pour lacy on hot tawa and cook crisp.')
r('Ven pongal with sambar', 'South Indian', 'B', 'Pressure-cooked', f'rice:45 moong_dal:20 ghee:7 pepper:1 cumin:1 cashew:4 toor:15 tamarind:3 {T_S}', 'Pressure-cook rice and moong dal soft.|Temper with ghee, pepper, cumin and cashew; serve with sambar.')
r('Sambar rice with poriyal', 'South Indian', 'LD', 'Pressure-cooked', f'rice:55 toor:30 drumstick:40 cabbage:60 coconut:8 tamarind:4 oil:6 {T_S} dhania:1', 'Cook sambar with vegetables and tamarind; mix with rice.|Serve with cabbage poriyal.')
r('Curd rice with pomegranate', 'South Indian', 'LDT', 'Assembled', f'rice:50 curd:120 pomegranate:20 ginger:2 chilli:1 oil:3 {T_S}', 'Mash cooked rice with curd.|Temper with mustard and curry leaves; top with pomegranate.')
r('Lemon rice with peanuts', 'South Indian', 'LT', 'Sautéed', f'rice:60 peanut:12 lemon:10 chana_dal:4 oil:6 turmeric:0.5 {T_S}', 'Temper mustard, chana dal and peanuts with turmeric.|Toss with rice and lemon.')
r('Rasam rice with beans poriyal', 'South Indian', 'LD', 'Simmered', f'rice:55 toor:15 tomato:60 tamarind:4 pepper:1 beans:80 coconut:8 oil:5 {T_S}', 'Simmer tomato-pepper rasam with a little dal.|Serve with rice and beans poriyal.')
r('Chettinad chicken with rice', 'Chettinad', 'LD', 'Simmered', f'chicken_thigh:130 rice:50 onion:40 tomato:40 dry_coconut:8 pepper:2 oil:8 curry_leaves:2 salt:2 {GM}', 'Roast and grind Chettinad spices with coconut.|Simmer chicken in the masala; serve with rice.')
r('Kuzhi paniyaram (6)', 'South Indian', 'BE', 'Pan-cooked', f'parboiled:40 urad:12 onion:20 chilli:2 oil:4 {T_S}', 'Add onion and chilli to dosa batter.|Cook in paniyaram pan with little oil.')
r('Adai with avial', 'South Indian', 'BL', 'Pan-cooked', 'rice:25 toor:10 chana_dal:10 urad:5 moong_dal:5 carrot:30 beans:30 raw_banana:30 coconut:12 curd:30 coconut_oil:6 salt:2', 'Make thick lentil-rice adai on tawa.|Serve with coconut-curd avial.')
r('Mor kuzhambu with rice', 'South Indian', 'LD', 'Simmered', f'curd:120 ash_gourd:80 coconut:10 rice:55 oil:4 toor:5 {T_S}', 'Simmer ash gourd in spiced coconut-buttermilk.|Serve with rice.')
r('Sundal (chickpea)', 'South Indian', 'ET', 'Sautéed', f'kala_chana:40 coconut:8 oil:3 chilli:1 {T_S}', 'Boil chana; temper with mustard and curry leaves.|Toss with grated coconut.')
r('Ragi dosa with chutney', 'South Indian', 'BD', 'Pan-cooked', f'ragi:40 rice:15 urad:8 coconut:12 oil:5 {T_S}', 'Make ragi-rice batter.|Cook thin dosas; serve with coconut chutney.')
r('Millet (little millet) pongal', 'South Indian', 'BD', 'Pressure-cooked', 'samai:50 moong_dal:20 ghee:6 pepper:1 cumin:1 curry_leaves:2 salt:2', 'Pressure-cook millet with moong dal.|Temper with ghee, pepper and cumin.')
r('Kodo millet lemon rice', 'South Indian', 'LT', 'Sautéed', f'kodo:55 peanut:10 lemon:8 oil:5 turmeric:0.5 {T_S}', 'Cook kodo millet fluffy.|Toss with peanut tempering and lemon.')

# ---------------- Kerala ----------------
r('Puttu and kadala curry', 'Kerala', 'B', 'Steamed', 'rice:50 coconut:15 kala_chana:35 onion:30 tomato:30 coconut_oil:5 dhania:1 salt:2', 'Steam rice flour layered with coconut.|Serve with black chickpea curry.')
r('Appam with vegetable stew', 'Kerala', 'BD', 'Pan-cooked', 'rice:55 coconut_milk:60 potato:40 carrot:30 beans:30 peas:20 coconut_oil:4 ginger:2 salt:2', 'Make lacy appams from fermented rice batter.|Serve with mild coconut-milk stew.')
r('Kerala fish curry with matta rice', 'Kerala', 'LD', 'Simmered', 'karimeen:130 parboiled:60 coconut:15 shallot:20 red_chilli:2 coconut_oil:6 curry_leaves:2 tamarind:4 salt:2', 'Simmer fish in red chilli-tamarind curry.|Serve with matta (parboiled) rice.')
r('Avial with rice', 'Kerala', 'LD', 'Simmered', 'carrot:40 beans:40 raw_banana:40 drumstick:30 pumpkin:30 coconut:20 curd:40 coconut_oil:6 rice:55 salt:2', 'Cook mixed vegetables; add ground coconut and curd.|Finish with coconut oil and curry leaves; serve with rice.')
r('Thoran (cabbage) with rice and dal', 'Kerala', 'LD', 'Stir-fried', 'cabbage:120 coconut:15 moong_dal:25 rice:50 coconut_oil:6 mustard:1 curry_leaves:2 salt:2', 'Stir-fry cabbage with grated coconut.|Serve with rice and simple dal.')
r('Egg roast with appam', 'Kerala', 'BD', 'Sautéed', 'egg:100 rice:45 onion:80 tomato:40 coconut_oil:7 ginger:3 garlic:3 dhania:1 salt:2', 'Slow-roast onions with spices; add boiled eggs.|Serve with appam.')
r('Chicken stew with appam', 'Kerala', 'BD', 'Simmered', 'chicken:110 rice:45 coconut_milk:60 potato:40 onion:30 coconut_oil:4 ginger:3 pepper:0.5 salt:2', 'Simmer chicken and potato in mild coconut milk with whole spices.|Serve with appam.')
r('Kappa (tapioca) with fish curry', 'Kerala', 'LD', 'Boiled', 'tapioca:150 sardine:100 coconut:10 red_chilli:2 coconut_oil:6 tamarind:3 salt:2', 'Boil and mash tapioca with coconut.|Serve with spicy sardine curry.')
r('Moringa leaf thoran with rice', 'Kerala', 'LD', 'Stir-fried', 'moringa_leaves:80 coconut:15 rice:55 toor:20 coconut_oil:5 mustard:1 salt:2', 'Stir-fry moringa leaves with coconut.|Serve with rice and dal.')

# ---------------- Karnataka / Udupi ----------------
r('Bisi bele bath', 'Karnataka', 'LD', 'Pressure-cooked', 'rice:45 toor:25 carrot:30 beans:30 peas:20 tamarind:4 dry_coconut:5 ghee:6 salt:2 dhania:1', 'Cook rice, dal and vegetables together.|Simmer with bisi bele masala and tamarind; finish with ghee.')
r('Ragi mudde with soppu saaru', 'Karnataka', 'LD', 'Boiled', 'ragi:60 toor:20 spinach:80 amaranth_leaves:40 tomato:30 oil:4 salt:2', 'Cook ragi flour into a firm ball.|Serve with leafy-green dal saaru.')
r('Set dosa with sagu', 'Karnataka', 'B', 'Pan-cooked', 'rice:50 poha:10 urad:8 potato:40 carrot:20 peas:20 coconut:10 oil:6 salt:2', 'Make soft thick dosas.|Serve with vegetable sagu.')
r('Akki rotti', 'Karnataka', 'B', 'Pan-cooked', 'rice:55 onion:30 carrot:20 coconut:8 dill:0 oil:5 chilli:2 salt:1.5'.replace(' dill:0',''), 'Mix rice flour with vegetables and coconut.|Pat thin and cook on tawa.')
r('Vangi bath', 'Karnataka', 'LT', 'Sautéed', 'rice:55 brinjal:100 peanut:8 dry_coconut:5 tamarind:3 oil:6 mustard:1 salt:2', 'Cook brinjal with vangi bath masala.|Toss with rice.')
r('Neer dosa with coconut chutney', 'Karnataka', 'B', 'Pan-cooked', 'rice:55 coconut:20 oil:3 salt:1.5', 'Make thin rice-coconut batter.|Cook delicate dosas; serve with chutney.')
r('Mangalorean chicken ghee roast (lighter)', 'Karnataka', 'LD', 'Sautéed', 'chicken_thigh:130 curd:30 ghee:8 tamarind:3 red_chilli:3 garlic:4 rice:45 salt:2', 'Roast chilli-garlic masala in ghee.|Cook chicken in it until dry; serve with rice.')

# ---------------- Andhra / Telangana ----------------
r('Pesarattu with ginger chutney', 'Andhra', 'B', 'Pan-cooked', 'moong:55 rice:10 onion:20 ginger:5 chilli:2 oil:5 salt:1.5', 'Grind soaked whole moong with ginger and chilli.|Cook thin crepes; serve with ginger chutney.')
r('Gongura-style dal with rice', 'Andhra', 'LD', 'Pressure-cooked', 'toor:35 spinach:80 tamarind:4 rice:55 oil:6 garlic:3 red_chilli:1 mustard:1 salt:2', 'Cook dal with sour greens.|Temper with garlic and red chilli; serve with rice.')
r('Andhra chicken curry with rice', 'Andhra', 'LD', 'Simmered', f'chicken_thigh:130 rice:55 onion:40 tomato:40 red_chilli:2 oil:8 curry_leaves:2 salt:2 {GM}', 'Cook fiery onion-chilli masala.|Simmer chicken until done; serve with rice.')
r('Tomato pappu with rice', 'Andhra', 'LD', 'Pressure-cooked', 'toor:35 tomato:100 rice:55 ghee:5 garlic:3 mustard:1 curry_leaves:2 salt:2', 'Cook dal with tomatoes.|Temper with garlic; serve with rice.')
r('Upma pesarattu (MLA pesarattu)', 'Andhra', 'B', 'Pan-cooked', 'moong:45 suji:25 onion:20 oil:6 ginger:3 chilli:2 salt:1.5', 'Make pesarattu and fill with a little upma.')
r('Bagara rice with dalcha', 'Telangana', 'LD', 'One-pot', f'rice:55 chana_dal:25 lauki:60 tamarind:3 onion:30 oil:7 salt:2 {GM}', 'Cook rice with whole spices and fried onion.|Serve with chana dal-lauki dalcha.')
r('Royyala (prawn) iguru with rice', 'Andhra', 'LD', 'Sautéed', 'prawns:120 rice:55 onion:40 tomato:30 red_chilli:2 oil:7 curry_leaves:2 salt:2', 'Cook prawns in thick spicy onion masala.|Serve with rice.')

# ---------------- Indo-Chinese ----------------
r('Veg hakka noodles', 'Indo-Chinese', 'LD', 'Stir-fried', 'pasta:60 cabbage:50 capsicum:30 carrot:30 spring_onion:10 soy_sauce:6 vinegar:3 garlic:3 oil:7 salt:1', 'Boil noodles; stir-fry vegetables on high heat.|Toss with noodles, soy and vinegar.')
r('Chicken hakka noodles', 'Indo-Chinese', 'LD', 'Stir-fried', 'pasta:55 chicken:90 cabbage:40 capsicum:30 carrot:20 spring_onion:10 soy_sauce:6 garlic:3 oil:7 salt:1', 'Stir-fry chicken and vegetables.|Toss with noodles and sauces.')
r('Veg fried rice', 'Indo-Chinese', 'LD', 'Stir-fried', 'rice:60 carrot:30 beans:30 cabbage:30 spring_onion:10 soy_sauce:5 garlic:3 oil:7 salt:1', 'Use day-old rice; stir-fry vegetables on high heat.|Toss with rice and soy sauce.')
r('Egg fried rice', 'Indo-Chinese', 'LD', 'Stir-fried', 'rice:60 egg:55 carrot:30 beans:20 spring_onion:10 soy_sauce:5 garlic:3 oil:7 salt:1', 'Scramble egg; stir-fry vegetables.|Toss with rice and soy sauce.')
r('Chilli paneer (dry, light)', 'Indo-Chinese', 'ELD', 'Stir-fried', 'paneer:80 capsicum:50 onion:40 cornflour:6 soy_sauce:5 vinegar:3 garlic:3 oil:6 salt:1', 'Pan-sear paneer cubes.|Toss with peppers, onion and chilli-soy sauce.')
r('Chilli chicken (dry, light)', 'Indo-Chinese', 'ELD', 'Stir-fried', 'chicken:130 capsicum:50 onion:40 cornflour:6 soy_sauce:6 vinegar:3 garlic:4 oil:6 salt:1', 'Pan-sear chicken pieces.|Toss with peppers and chilli-soy sauce.')
r('Gobi manchurian (baked) with fried rice', 'Indo-Chinese', 'LD', 'Baked', 'cauli:120 cornflour:10 maida:10 rice:50 spring_onion:10 soy_sauce:6 garlic:4 ketchup:8 oil:7 salt:1', 'Bake battered cauliflower until crisp.|Toss in manchurian sauce; serve with fried rice.')
r('Hot and sour veg soup', 'Indo-Chinese', 'DE', 'Simmered', 'cabbage:30 carrot:20 mushroom:30 tofu:40 cornflour:6 soy_sauce:5 vinegar:5 pepper:0.5 salt:1', 'Simmer vegetables and tofu in stock.|Thicken lightly; season with soy, vinegar and pepper.')
r('Sweet corn chicken soup', 'Indo-Chinese', 'DE', 'Simmered', 'corn:60 chicken:60 egg_white:30 cornflour:5 pepper:0.5 salt:1', 'Simmer corn and shredded chicken in stock.|Stir in egg white; thicken lightly.')
r('Tofu and broccoli stir-fry with rice', 'Indo-Chinese', 'LD', 'Stir-fried', 'tofu:150 broccoli:100 rice:50 garlic:3 ginger:3 soy_sauce:6 sesame_oil:4 oil:3 salt:0.5', 'Stir-fry tofu and broccoli with garlic and ginger.|Serve over rice.')

# ---------------- Continental / global, popular in India ----------------
r('Overnight oats with fruit and nuts', 'Continental', 'BT', 'No-cook', 'oats:45 milk:150 chia:5 banana:50 almond:6 honey:5', 'Soak oats and chia in milk overnight.|Top with banana and almonds.')
r('Oats porridge with apple and cinnamon', 'Continental', 'B', 'Simmered', 'oats:45 toned_milk:200 apple:80 walnut:5 honey:5', 'Cook oats in milk.|Top with apple and walnuts.')
r('Masala oats with vegetables', 'Continental-Indian', 'BD', 'Simmered', f'oats:50 onion:20 tomato:30 carrot:20 peas:20 oil:4 {T_N}', 'Sauté vegetables with spices.|Add oats and water; cook until creamy.')
r('Vegetable omelette with toast', 'Continental', 'B', 'Pan-cooked', 'egg:110 onion:20 tomato:30 capsicum:20 spinach:20 bread_ww:50 oil:4 salt:1.5', 'Whisk eggs with vegetables.|Cook omelette; serve with toast.')
r('Egg white scramble with toast', 'Continental', 'BQ', 'Pan-cooked', 'egg_white:150 egg:50 spinach:30 mushroom:40 bread_ww:50 oil:3 salt:1.5', 'Scramble egg whites and one egg with vegetables.|Serve with toast.')
r('Paneer sandwich (grilled)', 'Continental-Indian', 'BT', 'Grilled', 'bread_ww:60 paneer:50 cucumber:30 tomato:30 onion:15 mint:5 butter:3 salt:1', 'Fill bread with spiced paneer and vegetables.|Grill until crisp.')
r('Peanut butter banana toast', 'Continental', 'BP', 'Assembled', 'bread_ww:50 peanut_butter:16 banana:60', 'Spread peanut butter on toast.|Top with banana slices.')
r('Greek-style yogurt bowl', 'Continental', 'BMN', 'Assembled', 'lowfat_curd:180 strawberry:50 pomegranate:30 almond:6 chia:5 honey:5', 'Top thick curd with fruit, almonds and chia.')
r('Grilled chicken with sautéed vegetables', 'Continental', 'LD', 'Grilled', 'chicken:150 broccoli:80 zucchini:60 carrot:40 olive_oil:6 garlic:3 lemon:5 pepper:0.5 salt:2', 'Season and grill chicken breast.|Sauté vegetables with garlic and olive oil.')
r('Grilled fish with mashed sweet potato', 'Continental', 'LD', 'Grilled', 'basa:150 sweet_potato:120 beans:60 olive_oil:6 lemon:8 garlic:3 salt:2', 'Grill fish with lemon and garlic.|Serve with mashed sweet potato and beans.')
r('Quinoa vegetable bowl', 'Continental', 'LDT', 'Assembled', 'quinoa:50 kala_chana:25 cucumber:50 tomato:50 capsicum:30 lettuce:30 olive_oil:6 lemon:8 salt:1.5', 'Cook quinoa and chickpeas.|Toss with vegetables and lemon dressing.')
r('Chicken quinoa bowl', 'Continental', 'LDT', 'Assembled', 'quinoa:45 chicken:110 corn:40 tomato:50 lettuce:40 olive_oil:5 lemon:8 salt:1.5', 'Grill chicken; cook quinoa.|Assemble with vegetables and dressing.')
r('Whole-wheat pasta in tomato sauce with vegetables', 'Continental', 'LD', 'Boiled', 'pasta:65 tomato:120 zucchini:50 capsicum:40 mushroom:40 cheese:10 olive_oil:6 garlic:3 salt:2', 'Boil pasta.|Toss with garlic-tomato sauce and vegetables; top with cheese.')
r('Hummus with veggie sticks and pita', 'Mediterranean', 'ET', 'Assembled', 'hummus:60 pita:30 carrot:50 cucumber:50', 'Serve hummus with vegetable sticks and pita.')
r('Mediterranean chickpea salad', 'Mediterranean', 'LT', 'Assembled', 'kala_chana:40 cucumber:60 tomato:60 onion:20 olives:15 cheese:15 olive_oil:6 lemon:8 salt:1', 'Toss chickpeas with vegetables, olives and cheese.|Dress with lemon and olive oil.')
r('Chicken wrap (whole wheat)', 'Continental', 'LT', 'Assembled', 'tortilla:50 chicken:90 lettuce:30 tomato:30 onion:20 curd:30 mint:3 salt:1', 'Fill tortilla with grilled chicken, salad and mint-curd sauce.|Roll tight.')
r('Paneer kathi roll', 'Continental-Indian', 'LT', 'Pan-cooked', 'atta:50 paneer:60 onion:30 capsicum:30 curd:20 oil:5 red_chilli:0.5 salt:1.5', 'Cook spiced paneer with onion and peppers.|Roll in a whole-wheat roti.')
r('Egg kathi roll', 'Bengali', 'LT', 'Pan-cooked', 'atta:50 egg:55 onion:30 cucumber:30 lemon:5 oil:5 salt:1', 'Cook roti with an egg layer.|Fill with onion and cucumber; roll.')
r('Tomato basil soup with toast', 'Continental', 'DE', 'Simmered', 'tomato:250 onion:30 garlic:3 bread_ww:30 olive_oil:5 cream:5 salt:1.5', 'Simmer tomatoes with onion and garlic; blend.|Serve with toast.')
r('Lentil soup (masoor)', 'Continental-Indian', 'DE', 'Simmered', 'masoor:40 carrot:30 tomato:50 onion:30 garlic:3 olive_oil:4 cumin:1 lemon:5 salt:1.5', 'Simmer lentils with vegetables until soft; blend.|Finish with lemon.')
r('Broccoli almond soup', 'Continental', 'DE', 'Simmered', 'broccoli:150 onion:30 almond:8 toned_milk:80 olive_oil:3 pepper:0.5 salt:1', 'Simmer broccoli and onion; blend with almonds.|Add milk and season.')
r('Baked sweet potato chaat', 'Continental-Indian', 'ET', 'Baked', 'sweet_potato:150 lemon:8 pomegranate:20 coriander:3 chilli:1 salt:1', 'Bake sweet potato cubes.|Toss with lemon, chaat spices and pomegranate.')
r('Salmon with quinoa and greens', 'Continental', 'LD', 'Grilled', 'salmon:130 quinoa:40 spinach:60 broccoli:60 olive_oil:5 lemon:8 salt:1.5', 'Pan-sear salmon.|Serve with quinoa and wilted greens.')

# ---------------- Snacks, drinks, small plates (all-India) ----------------
r('Roasted makhana', 'All-India', 'ETM', 'Roasted', 'makhana:30 ghee:4 pepper:0.3 salt:0.5', 'Roast makhana in a little ghee until crisp; season.')
r('Roasted chana and peanuts', 'All-India', 'ETM', 'Roasted', 'kala_chana:25 peanut:10', 'Dry-roast and mix; keep in a jar for travel.')
r('Fruit bowl (seasonal)', 'All-India', 'MBT', 'Assembled', 'papaya:100 apple:80 pomegranate:40 orange:60', 'Cut fresh fruit and serve immediately.')
r('Apple with peanut butter', 'All-India', 'MEP', 'Assembled', 'apple:150 peanut_butter:15', 'Slice apple; serve with peanut butter.')
r('Banana and almonds', 'All-India', 'PMT', 'Assembled', 'banana:100 almond:10', 'One banana with a few almonds.')
r('Guava with chaat masala', 'All-India', 'MT', 'Assembled', 'guava:150 salt:0.3 lemon:3', 'Slice guava; sprinkle chaat masala.')
r('Boiled eggs (2)', 'All-India', 'BEQT', 'Boiled', 'egg:110 pepper:0.3 salt:0.5', 'Boil eggs 9 minutes; peel and season.')
r('Bhel (light)', 'Maharashtrian', 'ET', 'Assembled', 'murmura:25 sprouts:40 onion:20 tomato:30 cucumber:30 peanut:8 lemon:5 coriander:3 salt:1', 'Toss puffed rice with sprouts, vegetables and peanuts.|Add lemon and coriander just before eating.')
r('Corn chaat', 'All-India', 'ET', 'Assembled', 'corn:100 onion:15 tomato:20 lemon:5 butter:3 coriander:3 salt:0.5', 'Boil corn; toss with vegetables, lemon and a little butter.')
r('Paneer cubes with pepper', 'All-India', 'EQN', 'Assembled', 'paneer:60 pepper:0.3 salt:0.3', 'Cube fresh paneer; season with pepper.')
r('Peanut chikki (small)', 'All-India', 'ET', 'Set', 'peanut:20 jaggery:15', 'Cook jaggery to hard-ball stage, mix peanuts and set.')
r('Dry fruit and seed mix', 'All-India', 'MT', 'Assembled', 'almond:8 walnut:6 pumpkin_seed:6 raisin:6', 'Mix and portion into small boxes.')
r('Coconut water with chia', 'South Indian', 'MW', 'Assembled', 'coconut_water:250 chia:5 lemon:3', 'Stir chia into a glass of coconut water; rest 5 minutes.')
r('Haldi doodh', 'All-India', 'N', 'Simmered', 'toned_milk:200 turmeric:1 pepper:0.2 jaggery:4', 'Warm milk with turmeric, pepper and a little jaggery.')
r('Warm milk with almonds', 'All-India', 'N', 'Simmered', 'toned_milk:200 almond:6', 'Warm milk; serve with almonds.')
r('Jeera-lemon water', 'All-India', 'W', 'Brewed', 'cumin:2 lemon:10 honey:4', 'Boil cumin in water, cool slightly; add lemon and honey.')
r('Soaked almonds and walnuts', 'All-India', 'W', 'Soaked', 'almond:10 walnut:6', 'Soak overnight; peel almonds in the morning.')
r('Methi water with soaked raisins', 'All-India', 'W', 'Soaked', 'methi_seed:3 raisin:8', 'Soak methi seeds and raisins overnight; drink the water and eat raisins.')
r('Whey protein shake with milk', 'Continental', 'QP', 'Blended', 'whey:30 toned_milk:200', 'Blend whey with milk.')
r('Banana peanut butter smoothie', 'Continental', 'PQB', 'Blended', 'banana:100 peanut_butter:15 toned_milk:200 oats:15', 'Blend all until smooth.')
r('Mango lassi (small)', 'Punjabi', 'M', 'Blended', 'curd:120 mango:80 cardamom:0.2', 'Blend curd and mango with cardamom.')
r('Ragi malt', 'Karnataka', 'BWQ', 'Simmered', 'ragi:25 toned_milk:150 jaggery:5 cardamom:0.2', 'Cook ragi flour in water until thick; add milk and jaggery.')
r('Sprouted moong salad with paneer', 'All-India', 'LDT', 'Assembled', 'sprouts:120 paneer:40 cucumber:50 tomato:50 lemon:8 coriander:3 salt:1', 'Toss sprouts and paneer cubes with vegetables and lemon.')
r('Paneer and vegetable salad', 'All-India', 'LD', 'Assembled', 'paneer:80 lettuce:40 cucumber:60 tomato:60 capsicum:30 olive_oil:5 lemon:8 salt:1', 'Toss paneer with vegetables and lemon dressing.')
r('Egg salad bowl', 'All-India', 'LDT', 'Assembled', 'egg:110 lettuce:40 cucumber:60 tomato:60 corn:30 olive_oil:4 lemon:8 pepper:0.3 salt:1', 'Toss sliced boiled eggs with vegetables and dressing.')
r('Cucumber raita', 'All-India', 'LD', 'Assembled', 'curd:120 cucumber:60 cumin:0.5 mint:2 salt:1', 'Mix grated cucumber into curd; season with roasted cumin.')
r('Vegetable raita', 'All-India', 'LD', 'Assembled', 'curd:120 onion:20 tomato:20 cucumber:30 cumin:0.5 salt:1', 'Mix chopped vegetables into curd; season.')
r('Phulka (1, no ghee)', 'All-India', 'LD', 'Tawa', 'atta:30', 'Roll thin and puff over flame.')
r('Jowar roti (1)', 'All-India', 'LD', 'Tawa', 'jowar:35', 'Pat dough thin and cook on tawa.')
r('Steamed rice (1 katori)', 'All-India', 'LD', 'Boiled', 'rice:50', 'Rinse and cook rice in 2 parts water.')
r('Brown rice (1 katori)', 'All-India', 'LD', 'Boiled', 'brown_rice:50', 'Soak 30 minutes; cook in 2.5 parts water.')
r('Kachumber salad', 'All-India', 'LD', 'Assembled', 'cucumber:80 tomato:60 onion:30 lemon:5 coriander:3 salt:0.5', 'Dice and toss with lemon and salt.')
r('Vegetable dalia (savoury)', 'North Indian', 'BD', 'Pressure-cooked', f'dalia:50 moong_dal:15 carrot:30 peas:30 tomato:30 ghee:5 {T_N}', 'Roast broken wheat; pressure-cook with dal and vegetables.')
r('Sweet dalia with milk', 'North Indian', 'B', 'Simmered', 'dalia:40 toned_milk:200 jaggery:8 almond:5 cardamom:0.2', 'Cook broken wheat in milk with jaggery.')
r('Vermicelli upma (semiya)', 'South Indian', 'B', 'Sautéed', f'vermicelli:55 onion:30 carrot:20 peas:20 oil:6 {T_S}', 'Roast vermicelli; cook with tempered vegetables.')
r('Poha with sprouts', 'Maharashtrian', 'BT', 'Sautéed', f'poha:50 sprouts:50 onion:30 peanut:8 lemon:5 oil:5 {T_S} turmeric:0.5', 'Make kanda poha and fold in steamed sprouts.')
r('Idli with peanut chutney (3)', 'South Indian', 'BT', 'Steamed', 'parboiled:50 urad:15 peanut:15 chilli:1 tamarind:1 salt:1', 'Steam idlis.|Serve with roasted peanut chutney.')
r('Moong dal khichdi with curd', 'All-India', 'LDN', 'Pressure-cooked', 'rice:40 moong_dal:30 curd:80 ghee:6 cumin:1 turmeric:0.5 hing:0.1 salt:2', 'Pressure-cook rice and moong dal soft.|Temper with ghee and cumin; serve with curd.')
r('Oats khichdi', 'All-India', 'LD', 'Pressure-cooked', f'oats:40 moong_dal:25 carrot:30 peas:30 ghee:5 {T_N}', 'Cook oats, dal and vegetables together until soft.')
r('Quinoa khichdi', 'All-India', 'LD', 'Pressure-cooked', f'quinoa:45 moong_dal:25 carrot:30 beans:30 ghee:5 {T_N}', 'Cook quinoa with dal and vegetables until soft.')
r('Paneer bhurji with 2 phulkas', 'North Indian', 'BLD', 'Scrambled', f'paneer:80 atta:60 onion:30 tomato:40 capsicum:20 oil:5 {T_N}', 'Scramble crumbled paneer with onion-tomato masala.|Serve with phulkas.')
r('Egg bhurji with 2 phulkas', 'North Indian', 'BLD', 'Scrambled', f'egg:110 atta:60 onion:30 tomato:40 oil:5 {T_N}', 'Scramble eggs with onion and tomato.|Serve with phulkas.')
r('Chicken keema with peas and phulka', 'North Indian', 'LD', 'Simmered', f'chicken:120 peas:40 atta:40 onion:40 tomato:40 oil:6 ginger:3 garlic:3 {T_N} {GM}', 'Cook minced chicken with onion-tomato masala and peas.|Serve with phulka.')
r('Fish tikka with salad', 'Punjabi', 'LD', 'Grilled', 'basa:150 curd:30 lemon:8 cucumber:60 onion:30 oil:4 ajwain:0.5 red_chilli:1 salt:2', 'Marinate fish in spiced curd.|Grill; serve with salad.')
r('Prawn curry (coconut) with rice', 'South Indian', 'LD', 'Simmered', 'prawns:120 rice:55 coconut:20 onion:30 tomato:30 coconut_oil:6 red_chilli:1.5 turmeric:0.5 salt:2', 'Simmer prawns in coconut-onion curry.|Serve with rice.')
r('Methi malai paneer (lighter) with phulka', 'North Indian', 'LD', 'Simmered', 'paneer:70 methi:40 toned_milk:60 onion:30 cashew:5 atta:40 oil:5 salt:2', 'Cook onion-cashew base with methi.|Add milk and paneer; serve with phulka.')
r('Kadai vegetables with phulka', 'North Indian', 'LD', 'Stir-fried', f'capsicum:50 cauli:60 carrot:40 beans:40 onion:30 tomato:40 atta:60 oil:7 {T_N} {GM}', 'Stir-fry vegetables in kadai masala.|Serve with phulkas.')
r('Tinda masala with roti', 'North Indian', 'LD', 'Simmered', f'tinda:150 onion:30 tomato:40 atta:60 oil:6 {T_N}', 'Cook tinda in onion-tomato masala.|Serve with roti.')
r('Turai chana dal with roti', 'North Indian', 'LD', 'Pressure-cooked', f'turai:150 chana_dal:25 atta:60 tomato:30 oil:5 {T_N}', 'Cook ridge gourd with chana dal.|Serve with roti.')
r('Karela (stuffed, baked) with dal and roti', 'North Indian', 'LD', 'Baked', f'karela:120 onion:30 besan:8 moong_dal:25 atta:40 oil:6 {T_N}', 'Stuff karela with spiced onion-besan and bake.|Serve with dal and roti.')
r('Arbi (colocasia) dry with roti', 'North Indian', 'LD', 'Stir-fried', 'arbi:150 atta:60 oil:7 ajwain:0.5 red_chilli:1 turmeric:0.5 salt:2', 'Boil and peel arbi; stir-fry with ajwain.|Serve with roti.')
r('Pumpkin sabzi (khatta meetha) with roti', 'North Indian', 'LD', 'Simmered', 'pumpkin:180 atta:60 jaggery:5 lemon:4 oil:6 methi_seed:0.5 salt:2', 'Cook pumpkin with methi seeds, jaggery and lemon.|Serve with roti.')

# ---------------- Jain-friendly (no onion, garlic, root vegetables) ----------------
r('Jain dal with rice', 'Jain', 'LD', 'Pressure-cooked', 'toor:35 rice:55 tomato:50 ghee:6 cumin:1 turmeric:0.5 hing:0.1 salt:2', 'Cook dal with tomato and turmeric.|Temper with ghee, cumin and hing; serve with rice.')
r('Jain paneer tomato sabzi with phulka', 'Jain', 'LD', 'Simmered', 'paneer:70 tomato:100 capsicum:40 atta:60 oil:6 cumin:1 red_chilli:0.5 salt:2', 'Cook paneer and capsicum in tomato gravy without onion or garlic.|Serve with phulka.')
r('Jain moong dal chilla', 'Jain', 'B', 'Pan-cooked', 'moong_dal:50 tomato:20 capsicum:20 chilli:1 coriander:3 oil:5 curd:60 salt:1.5', 'Grind moong dal; add tomato and capsicum.|Cook thin chillas.')
r('Jain cabbage peas sabzi with phulka', 'Jain', 'LD', 'Stir-fried', 'cabbage:150 peas:40 atta:60 oil:6 cumin:1 turmeric:0.5 salt:2', 'Stir-fry cabbage and peas with cumin.|Serve with phulka.')
r('Jain khichdi with kadhi', 'Jain', 'LD', 'Pressure-cooked', 'rice:40 moong_dal:25 curd:100 besan:10 ghee:6 cumin:1 hing:0.1 salt:2', 'Cook moong-rice khichdi.|Serve with besan-curd kadhi.')

# ---------------- Travel-friendly ----------------
r('Thepla and dry sabzi box', 'Gujarati', 'T', 'Pan-cooked', 'atta:60 methi:20 potato:60 oil:7 curd:0.1 turmeric:0.5 salt:2'.replace(' curd:0.1',''), 'Pack two theplas with dry potato sabzi; keeps well for a day.')
r('Paneer wrap box', 'Continental-Indian', 'T', 'Assembled', 'atta:50 paneer:60 capsicum:30 onion:20 oil:4 salt:1', 'Roll spiced paneer in a roti and wrap in foil.')
r('Idli box with podi', 'South Indian', 'T', 'Steamed', 'parboiled:50 urad:15 chana_dal:5 sesame:3 sesame_oil:4 red_chilli:0.5 salt:1', 'Coat idlis with podi and sesame oil; pack.')
r('Sprouts and fruit jar', 'All-India', 'T', 'Assembled', 'sprouts:80 apple:80 pomegranate:30 lemon:5 salt:0.5', 'Layer sprouts and fruit in a jar; add lemon when eating.')
r('Boiled egg and multigrain sandwich', 'Continental', 'T', 'Assembled', 'egg:110 bread_mg:50 cucumber:30 pepper:0.3 salt:0.5', 'Slice eggs into multigrain bread with cucumber.')
r('Khakhra, peanuts and fruit', 'Gujarati', 'T', 'Assembled', 'atta:30 peanut:12 orange:100 oil:2 salt:0.5', 'Pack khakhras, peanuts and an orange.')
r('Makhana and almond trail mix', 'All-India', 'T', 'Roasted', 'makhana:20 almond:8 pumpkin_seed:5 raisin:6', 'Mix roasted makhana with nuts, seeds and raisins.')

# ---------------- Validation and output ----------------
foods = {f['id']: f for f in json.load(open(os.path.join(os.path.dirname(__file__), '..', 'web', 'data', 'foods.json')))}
out, errs, seen = [], [], set()
for x in R:
    if x['name'] in seen: errs.append('duplicate: ' + x['name'])
    seen.add(x['name'])
    items = []
    for a, g in x['ing']:
        if a not in F: errs.append(f"{x['name']}: unknown alias {a}"); continue
        fid = F[a]
        if fid not in foods: errs.append(f"{x['name']}: food {fid} not in database"); continue
        if g > 0: items.append([fid, g])
    k = sum(foods[f]['kcal'] * g / 100 for f, g in items); p = sum((foods[f]['protein_g'] or 0) * g / 100 for f, g in items)
    out.append(dict(name=x['name'], cuisine=x['cuisine'], meal_slots=x['slots'], prep_method=x['prep'], servings=1, steps=x['steps'], ingredients=items, _kcal=round(k), _protein=round(p, 1)))
if errs: print('\n'.join(errs)); sys.exit(1)
json.dump([{k: v for k, v in o.items() if not k.startswith('_')} for o in out], open(os.path.join(os.path.dirname(__file__), '..', 'web', 'data', 'recipes.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(out), 'recipes;', len(set(o['cuisine'] for o in out)), 'cuisines')
print(Counter(o['cuisine'] for o in out).most_common())
sc = Counter(s for o in out for s in o['meal_slots']); print(sc)
for s in ['breakfast', 'lunch', 'dinner', 'evening_snack', 'mid_morning', 'travel']:
    ks = sorted(o['_kcal'] for o in out if s in o['meal_slots']); print(s, 'kcal min/median/max', ks[0], ks[len(ks)//2], ks[-1])
print('outliers:', [(o['name'], o['_kcal']) for o in out if o['_kcal'] > 750 or (o['_kcal'] < 60 and o['meal_slots'] != ['on_waking'])])
