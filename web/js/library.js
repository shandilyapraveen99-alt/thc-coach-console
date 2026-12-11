/* Library: recipes, meal templates, activities, sources */
(function () {
  'use strict';
  var A = window.APP, U = window.UI, E = window.Engine, sb = A.sb, S = A.S, q = A.q, $ = U.$, esc = U.esc, I = U.icon, on = A.on, val = U.val, num = U.num;
  var CUISINES = ['North Indian', 'Punjabi', 'Mughlai', 'Awadhi', 'Kashmiri', 'Rajasthani', 'Gujarati', 'Maharashtrian', 'Goan', 'Parsi', 'Sindhi', 'Bihari', 'Bengali', 'Odia', 'Assamese', 'North-East', 'South Indian', 'Chettinad', 'Kerala', 'Karnataka', 'Andhra', 'Telangana', 'Hyderabadi', 'Indo-Chinese', 'Continental', 'Continental-Indian', 'Mediterranean', 'Jain', 'All-India'];
  var RST = { draft: ['Not reviewed', 'gold'], approved: ['Approved', 'pri'], retired: ['Retired', ''] };
  function rPill(s) { var x = RST[s]; return '<span class="pill ' + x[1] + '">' + x[0] + '</span>'; }
  var TAG = { meat: 'Meat', fish: 'Fish', egg: 'Egg', dairy: 'Dairy', honey: 'Honey', root: 'Root veg', fungi: 'Mushroom', pork: 'Pork', alcohol: 'Alcohol' };
  function macro(ps) {
    var p = (ps.protein_g || 0) * 4, c = (ps.carb_g || 0) * 4, f = (ps.fat_g || 0) * 9, t = p + c + f || 1;
    return '<div class="macro"><b style="width:' + p / t * 100 + '%"></b><b style="width:' + c / t * 100 + '%"></b><b style="width:' + f / t * 100 + '%"></b></div>';
  }
  var RF = { st: 'all', slot: '', q: '', cu: '' }, SEL = {};

  A.views.recipes = async function () {
    var list = await q(sb.from('recipes').select('id, name, cuisine, status, servings, prep_method, meal_slots, per_serving, nutrition_score, nutrition_score_male, diet_tags').order('name')); if (!list) return;
    var cnt = { all: list.length, approved: 0, draft: 0, retired: 0 }; list.forEach(function (r) { cnt[r.status]++; });
    $('main').innerHTML = '<div class="head"><h1>Recipes</h1><span class="pill">' + list.length + '</span><span class="sp"></span><button class="btn pri" id="newRec">' + I('plus', 's') + 'New recipe</button></div>' +
      '<div class="row" style="margin-bottom:16px"><div class="seg" id="rs">' + [['all', 'All'], ['approved', 'Approved'], ['draft', 'Not reviewed'], ['retired', 'Retired']].map(function (x) { return '<button data-st="' + x[0] + '" class="' + (RF.st === x[0] ? 'on' : '') + '">' + x[1] + ' <span class="dim">' + cnt[x[0]] + '</span></button>'; }).join('') + '</div>' +
      '<select id="rSlot" style="width:auto;height:36px"><option value="">All meals</option>' + U.opt(A.SLOTS, RF.slot) + '</select>' +
      '<select id="rCu" style="width:auto;height:36px"><option value="">All cuisines</option>' + U.opt(list.map(function (r) { return r.cuisine; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).sort(), RF.cu) + '</select><span class="sp"></span>' +
      '<label class="search" style="max-width:260px;height:36px">' + I('search', 's') + '<input id="rq" placeholder="Filter recipes" value="' + esc(RF.q) + '"></label></div>' +
      '<div class="row hidden" id="bulk" style="margin:-4px 0 14px"><span class="pill gold" id="bulkN"></span><button class="btn sm" id="bulkAll">Select all shown</button><button class="btn sm" id="bulkNone">Clear</button><span class="sp"></span><button class="btn sm pri" id="bulkGo">' + I('check', 's') + 'Approve selected</button></div><div class="rgrid" id="rg"></div>';
    function draw() {
      var L = list.filter(function (r) { return (RF.st === 'all' || r.status === RF.st) && (!RF.slot || r.meal_slots.indexOf(RF.slot) >= 0) && (!RF.cu || r.cuisine === RF.cu) && (!RF.q || r.name.toLowerCase().indexOf(RF.q.toLowerCase()) >= 0); });
      var review = RF.st === 'draft'; $('bulk').classList.toggle('hidden', !review); $('bulkN').textContent = Object.keys(SEL).length + ' selected';
      $('rg').innerHTML = L.map(function (r) {
        var ps = r.per_serving || {};
        return '<div class="rcard' + (SEL[r.id] ? ' sel' : '') + '" data-go="#/recipes/' + r.id + '">' + (review ? '<label class="pick" data-pick="' + r.id + '"><input type="checkbox"' + (SEL[r.id] ? ' checked' : '') + '></label>' : '') + '<div class="top"><div><h3>' + esc(r.name) + '</h3><div class="xs dim" style="margin-top:3px">' + esc(r.cuisine || '') + ' · ' + (r.meal_slots.slice(0, 2).map(function (s) { return esc(A.SLOT[s]); }).join(', ') || '—') + '</div></div>' + A.scoreBadge(r.nutrition_score) + '</div>' +
          macro(ps) + '<div class="mstats"><div><b>' + U.n0(ps.kcal) + '</b><span>kcal</span></div><div><b>' + U.n1(ps.protein_g) + '</b><span>protein</span></div><div><b>' + U.n1(ps.carb_g) + '</b><span>carbs</span></div><div><b>' + U.n1(ps.fat_g) + '</b><span>fat</span></div></div>' +
          '<div class="row">' + rPill(r.status) + r.diet_tags.map(function (t) { return '<span class="pill">' + esc(TAG[t] || t) + '</span>'; }).join('') + '</div></div>';
      }).join('') || '<div class="empty" style="grid-column:1/-1">' + I('utensils', 'l') + 'No recipes match</div>';
      on('[data-go]', 'click', function (el, e) { if (e.target.closest('[data-pick]')) return; A.go(el.dataset.go); }, $('rg'));
      on('[data-pick]', 'click', function (el, e) { e.stopPropagation(); var id = el.dataset.pick, cb = el.querySelector('input'); if (e.target !== cb) cb.checked = !cb.checked; if (cb.checked) SEL[id] = 1; else delete SEL[id]; el.parentNode.classList.toggle('sel', cb.checked); $('bulkN').textContent = Object.keys(SEL).length + ' selected'; }, $('rg'));
      $('bulkAll').onclick = function () { L.forEach(function (r) { if (r.status === 'draft' && (r.per_serving || {}).kcal) SEL[r.id] = 1; }); draw(); };
      $('bulkNone').onclick = function () { SEL = {}; draw(); };
      $('bulkGo').onclick = async function () {
        var ids = Object.keys(SEL); if (!ids.length) return U.toast('Select recipes first', true);
        if (!(await U.confirm('Approve ' + ids.length + ' recipe' + (ids.length > 1 ? 's' : '') + '?', 'You confirm each has been reviewed: ingredients, portions, method and nutrition. Approved recipes can be used in plans and cannot be edited.', 'Approve'))) return;
        var ok = 0, fails = 0;
        for (var i = 0; i < ids.length; i += 25) { var r2 = await A.sb.from('recipes').update({ status: 'approved' }).in('id', ids.slice(i, i + 25)).eq('status', 'draft'); if (r2.error) fails++; else ok += Math.min(25, ids.length - i); }
        SEL = {}; U.toast(fails ? 'Some recipes could not be approved' : ok + ' approved', !!fails); A.views.recipes();
      };
    }
    on('[data-st]', 'click', function (b) { RF.st = b.dataset.st; [].forEach.call($('rs').children, function (x) { x.classList.toggle('on', x === b); }); draw(); });
    $('rSlot').onchange = function () { RF.slot = this.value; draw(); };
    $('rCu').onchange = function () { RF.cu = this.value; draw(); };
    $('rq').oninput = function () { RF.q = this.value; draw(); };
    $('newRec').onclick = function () {
      U.open(U.dhead('New recipe') + '<label class="f">Name<input id="nrN" required></label><div class="grid g2"><label class="f">Servings<input id="nrS" type="number" min="1" max="50" value="2"></label><label class="f">Preparation<input id="nrP" placeholder="e.g. Pressure-cooked"></label></div>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="nrGo">Create</button></div>', { center: true }, function () {
        $('nrGo').onclick = async function () { if (!val('nrN')) return $('nrN').reportValidity(); var r = await q(sb.from('recipes').insert({ name: val('nrN'), servings: num('nrS') || 1, prep_method: val('nrP') }).select().single()); if (r) A.go('#/recipes/' + r.id); };
      });
    };
    draw();
  };

  var NUT = [['kcal', 'Energy', 'kcal'], ['protein_g', 'Protein', 'g'], ['carb_g', 'Carbohydrate', 'g'], ['fat_g', 'Fat', 'g'], ['fibre_g', 'Fibre', 'g'], ['calcium_mg', 'Calcium', 'mg'], ['iron_mg', 'Iron', 'mg'], ['magnesium_mg', 'Magnesium', 'mg'], ['zinc_mg', 'Zinc', 'mg'], ['potassium_mg', 'Potassium', 'mg'], ['folate_ug', 'Folate', 'µg'], ['vit_b12_ug', 'Vitamin B12', 'µg'], ['vit_e_mg', 'Vitamin E', 'mg'], ['sodium_mg', 'Sodium', 'mg']];
  var INQ_N = [['protein_g', 'Protein'], ['calcium_mg', 'Calcium'], ['magnesium_mg', 'Magnesium'], ['iron_mg', 'Iron'], ['zinc_mg', 'Zinc'], ['folate_ug', 'Folate'], ['vit_b12_ug', 'B12']];
  function inqBar(v) { var p = v == null ? 0 : Math.min(100, v * 100); var c = v == null ? '#E9ECEF' : v >= 1 ? 'var(--pri)' : v >= 0.5 ? 'var(--gold)' : 'var(--red)'; return '<div class="mbar" style="margin:0;height:8px"><b style="width:' + p + '%;background:' + c + '"></b></div>'; }

  A.views.recipe = async function (id) {
    var r = await Promise.all([
      A.one(sb.from('recipes').select('*').eq('id', id).maybeSingle()),
      q(sb.from('recipe_ingredients').select('*, foods(*)').eq('recipe_id', id).order('position')),
      q(sb.rpc('recipe_qa', { rid: id }))
    ]);
    var rec = r[0], ing = r[1] || [], qa = Array.isArray(r[2]) ? r[2] : [];
    if (!rec) { $('main').innerHTML = '<div class="empty">' + I('utensils', 'l') + 'Recipe not found<a class="btn" href="#/recipes">Back to recipes</a></div>'; return; }
    var draft = rec.status === 'draft', ps = rec.per_serving || {}, d = rec.score_detail || {};
    var dis = draft ? '' : ' disabled';
    $('main').innerHTML = '<div class="head" style="margin-bottom:12px"><a class="sm dim row nw" href="#/recipes">' + I('chevl', 's') + 'Recipes</a></div>' +
      '<div class="chead" style="grid-template-columns:auto 1fr auto">' + A.scoreBadge(rec.nutrition_score) + '<div><h1>' + esc(rec.name) + '</h1><div class="meta">' + rPill(rec.status) + (rec.cuisine ? '<span class="pill pri">' + esc(rec.cuisine) + '</span>' : '') + (rec.prep_method ? '<span class="pill">' + esc(rec.prep_method) + '</span>' : '') + '<span class="pill">Serves ' + rec.servings + '</span>' + (ps.grams ? '<span class="pill">' + ps.grams + ' g / serving</span>' : '') + rec.diet_tags.map(function (t) { return '<span class="pill">' + esc(TAG[t] || t) + '</span>'; }).join('') + (rec.approved_at ? '<span class="pill pri">' + I('check', 's') + U.dt(rec.approved_at) + '</span>' : '') + '</div></div>' +
      '<div class="row nw">' + (draft ? '<button class="btn ghost ic" id="rDel" title="Delete">' + I('trash', 's') + '</button><button class="btn pri" id="rApprove"' + (ing.length ? '' : ' disabled') + '>' + I('check', 's') + 'Approve</button>' : '<button class="btn" id="rDup">' + I('copy', 's') + 'New version</button>' + (rec.status === 'approved' ? '<button class="btn" id="rRetire">Retire</button>' : '')) + '</div></div>' +
      (qa.length ? '<div class="alert gold" style="margin-top:14px">' + I('alert', 's') + '<div>' + qa.map(esc).join('<br>') + '</div></div>' : '') +
      '<div class="grid g-main" style="margin-top:14px"><div class="stack">' +
      '<div class="card"><div class="card-h"><h2>Ingredients</h2><span class="pill">' + ing.length + '</span><span class="sp"></span><span class="xs dim">Raw weight</span></div>' +
      (ing.length ? '<div class="tw"><table><tbody>' + ing.map(function (i) {
        return '<tr><td><b>' + esc(i.foods.name) + '</b>' + (i.foods.qa_flag ? ' <span class="pill gold" title="' + esc(i.foods.qa_flag) + '">Check</span>' : '') + '<div class="xs dim">' + esc(i.food_id) + ' ' + A.src(i.foods.source_id) + '</div></td>' +
          '<td class="r" style="width:120px">' + (draft ? '<input type="number" min="1" max="5000" step="1" value="' + i.grams + '" data-g="' + i.id + '" style="width:90px;text-align:right;height:34px">' : i.grams) + ' <span class="dim">g</span></td><td class="r sm" style="width:80px">' + U.n0(i.foods.kcal * i.grams / 100) + ' kcal</td>' +
          '<td style="width:40px">' + (draft ? '<button class="btn ghost sm ic" data-del="' + i.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty sm">No ingredients yet</div>') +
      (draft ? '<div class="grid" style="grid-template-columns:1fr 120px;margin-top:14px"><label class="search" style="max-width:none">' + I('search', 's') + '<input id="fq" placeholder="Add ingredient: paneer, moong dal, palak"></label><input id="fg" type="number" min="1" value="100" title="Grams"></div><div id="fr" class="res" style="margin-top:8px;border:none"></div>' : '') + '</div>' +
      '<div class="card"><div class="card-h"><h2>Details</h2><span class="sp"></span>' + (draft ? '<button class="btn sm" id="rfGo">Save</button>' : '') + '</div>' +
      '<div class="grid g3"><label class="f" style="grid-column:span 2">Name<input id="rfN" value="' + esc(rec.name) + '"' + dis + '></label><label class="f">Servings<input id="rfS" type="number" min="1" max="50" value="' + rec.servings + '"' + dis + '></label></div>' +
      '<label class="f" style="margin-top:12px">Cuisine<input id="rfC" list="cuList" value="' + esc(rec.cuisine) + '"' + dis + '><datalist id="cuList">' + CUISINES.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist></label>' +
      '<label class="f" style="margin-top:12px">Preparation<input id="rfP" value="' + esc(rec.prep_method) + '"' + dis + '></label>' +
      '<div class="f" style="margin-top:12px;font-size:12.5px;font-weight:650;color:var(--ink2)">Meals</div><div class="row" style="margin-top:6px">' + A.SLOTS.map(function (s) { var c = rec.meal_slots.indexOf(s[0]) >= 0; return '<label class="pill' + (c ? ' pri' : '') + '" style="padding:7px 11px;cursor:' + (draft ? 'pointer' : 'default') + '"><input type="checkbox" data-slot value="' + s[0] + '"' + (c ? ' checked' : '') + dis + ' style="display:none">' + s[1] + '</label>'; }).join('') + '</div>' +
      '<label class="f" style="margin-top:12px">Method<textarea id="rfM" rows="6" placeholder="One step per line"' + dis + '>' + esc((rec.steps || []).join('\n')) + '</textarea></label></div></div>' +
      '<div class="stack"><div class="card"><div class="card-h"><h2>Per serving</h2></div>' + macro(ps) + '<div class="legend" style="margin:8px 0 12px"><span><i style="background:var(--pri)"></i>Protein</span><span><i style="background:var(--gold)"></i>Carbs</span><span><i style="background:var(--blue)"></i>Fat</span></div>' +
      '<table><tbody>' + NUT.map(function (k) { var v = ps[k[0]]; return '<tr><td class="sm">' + k[1] + '</td><td class="r"><b>' + (v == null ? '—' : ['iron_mg', 'zinc_mg', 'vit_b12_ug', 'vit_e_mg'].indexOf(k[0]) >= 0 ? v : U.n1(v)) + '</b> <span class="xs dim">' + k[2] + '</span></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="card"><div class="card-h"><h2>Nutrient density</h2><span class="sp"></span>' + A.src('INQ_1979') + A.src('ICMR_NIN_2020') + '</div>' +
      '<div class="grid g2" style="margin-bottom:14px"><div class="kpi" style="padding:12px">' + U.ring(rec.nutrition_score, '#B5476B', U.n0(rec.nutrition_score)) + '<div class="k">Women</div></div><div class="kpi" style="padding:12px">' + U.ring(rec.nutrition_score_male, '#3F51B5', U.n0(rec.nutrition_score_male)) + '<div class="k">Men</div></div></div>' +
      (d.female ? '<div class="stack" style="gap:9px">' + INQ_N.map(function (n) { var v = d.female.inq[n[0]]; return '<div><div class="row sm"><span>' + n[1] + '</span><span class="sp"></span><b>' + (v == null ? '—' : v) + '</b></div>' + inqBar(v) + '</div>'; }).join('') + '</div>' : '<div class="empty sm">Add ingredients</div>') + '</div></div></div>';

    if (draft) {
      on('[data-slot]', 'change', function (c) { c.parentNode.classList.toggle('pri', c.checked); });
      $('rfGo').onclick = async function () {
        var steps = (val('rfM') || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        if (await q(sb.from('recipes').update({ name: val('rfN'), cuisine: val('rfC'), prep_method: val('rfP'), servings: num('rfS'), steps: steps, meal_slots: [].map.call(document.querySelectorAll('[data-slot]:checked'), function (x) { return x.value; }), updated_at: new Date().toISOString() }).eq('id', id))) { U.toast('Saved'); A.views.recipe(id); }
      };
      $('rApprove').onclick = async function () {
        if (await U.confirm('Approve ' + rec.name + '?', qa.length ? qa.length + ' ingredient(s) need checking' : '', 'Approve') && await q(sb.from('recipes').update({ status: 'approved' }).eq('id', id))) { U.toast('Approved'); A.views.recipe(id); }
      };
      $('rDel').onclick = async function () { if (await U.confirm('Delete this recipe?', '', 'Delete', true) && await q(sb.from('recipes').delete().eq('id', id))) { U.toast('Deleted'); A.go('#/recipes'); } };
      on('[data-del]', 'click', async function (b) { if (await q(sb.from('recipe_ingredients').delete().eq('id', b.dataset.del))) A.views.recipe(id); });
      on('[data-g]', 'change', async function (inp) { if (await q(sb.from('recipe_ingredients').update({ grams: Number(inp.value) }).eq('id', inp.dataset.g))) A.views.recipe(id); });
      var tmr; $('fq').addEventListener('input', function () {
        clearTimeout(tmr); tmr = setTimeout(async function () {
          var s = (val('fq') || '').replace(/[%,()_.]/g, ' ').trim(); if (s.length < 2) { $('fr').innerHTML = ''; return; }
          var res = await q(sb.from('foods').select('id, name, local_names, kcal, protein_g, source_id, qa_flag').or('name.ilike.%' + s + '%,local_names.ilike.%' + s + '%').limit(40)); if (!res) return;
          res.sort(function (a, b) { return (a.source_id === 'IFCT_2017' ? 0 : 1) - (b.source_id === 'IFCT_2017' ? 0 : 1) || a.name.length - b.name.length; });
          $('fr').innerHTML = res.map(function (f) { return '<button data-f="' + esc(f.id) + '"><span class="sp"><b>' + esc(f.name) + '</b>' + (f.qa_flag ? ' <span class="pill gold">Check</span>' : '') + '<div class="xs dim">' + esc((f.local_names || '').slice(0, 70)) + '</div></span><span class="sm" style="text-align:right">' + U.n0(f.kcal) + ' kcal<div class="xs dim">' + (f.source_id === 'IFCT_2017' ? 'IFCT' : 'USDA') + ' · per 100 g</div></span></button>'; }).join('') || '<div class="empty sm">No foods found</div>';
          $('fr').style.border = '1px solid var(--line)';
          on('[data-f]', 'click', async function (b) { if (await q(sb.from('recipe_ingredients').insert({ recipe_id: id, food_id: b.dataset.f, grams: num('fg') || 100, position: ing.length }))) A.views.recipe(id); }, $('fr'));
        }, 250);
      });
    } else {
      $('rDup').onclick = async function () {
        var nr = await q(sb.from('recipes').insert({ name: rec.name, cuisine: rec.cuisine, servings: rec.servings, prep_method: rec.prep_method, steps: rec.steps, meal_slots: rec.meal_slots }).select().single()); if (!nr) return;
        if (ing.length && !(await q(sb.from('recipe_ingredients').insert(ing.map(function (i) { return { recipe_id: nr.id, food_id: i.food_id, grams: i.grams, position: i.position }; }))))) return;
        U.toast('New version created'); A.go('#/recipes/' + nr.id);
      };
      if ($('rRetire')) $('rRetire').onclick = async function () { if (await U.confirm('Retire ' + rec.name + '?', '', 'Retire') && await q(sb.from('recipes').update({ status: 'retired' }).eq('id', id))) { U.toast('Retired'); A.views.recipe(id); } };
    }
  };

  /* ---------- Meal templates ---------- */
  A.views.templates = async function () {
    var r = await Promise.all([q(sb.from('plan_templates').select('*, profiles:created_by(full_name)').order('name')), q(sb.from('recipes').select('id, name, per_serving'))]);
    var list = r[0] || [], RM = {}; (r[1] || []).forEach(function (x) { RM[x.id] = x; });
    $('main').innerHTML = '<div class="head"><h1>Meal templates</h1><span class="pill">' + list.length + '</span></div>' +
      (list.length ? '<div class="rgrid">' + list.map(function (t) {
        var days = {}; (t.meals || []).forEach(function (m) { days[m.day_index] = 1; });
        return '<div class="rcard" data-t="' + t.id + '"><div class="top"><div><h3>' + esc(t.name) + '</h3><div class="xs dim" style="margin-top:3px">' + esc(t.profiles ? t.profiles.full_name : '') + ' · ' + U.dt(t.created_at) + '</div></div><span class="score tone-gold">' + I('layers') + '</span></div>' +
          (t.description ? '<div class="sm mut">' + esc(t.description) + '</div>' : '') +
          '<div class="mstats" style="grid-template-columns:repeat(3,1fr)"><div><b>' + U.n0(t.kcal_per_day) + '</b><span>kcal / day</span></div><div><b>' + (t.meals || []).length + '</b><span>meals</span></div><div><b>' + Object.keys(days).length + '</b><span>days</span></div></div></div>';
      }).join('') + '</div>' : '<div class="card empty">' + I('layers', 'l') + 'No templates yet<span class="sm">Save one from any client\'s weekly plan</span></div>');
    on('[data-t]', 'click', function (el) {
      var t = list.find(function (x) { return x.id === el.dataset.t; }), by = {};
      (t.meals || []).forEach(function (m) { (by[m.day_index] = by[m.day_index] || []).push(m); });
      var mine = t.created_by === S.me.id || S.me.role === 'admin';
      U.open(U.dhead(t.name) + (t.description ? '<div class="mut">' + esc(t.description) + '</div>' : '') +
        Object.keys(by).sort().map(function (d) {
          return '<div><h3 style="margin-bottom:6px">' + A.DAYS[d] + '</h3><div class="feed">' + by[d].sort(function (a, b) { return A.SLOTS.findIndex(function (s) { return s[0] === a.slot; }) - A.SLOTS.findIndex(function (s) { return s[0] === b.slot; }); }).map(function (m) {
            var rc = RM[m.recipe_id] || { name: 'Unavailable recipe', per_serving: {} };
            return '<div class="it" style="padding:7px 0"><span class="sm dim" style="width:100px">' + esc(A.SLOT[m.slot]) + '</span><span class="sp">' + esc(rc.name) + (m.servings !== 1 ? ' <span class="dim">×' + m.servings + '</span>' : '') + '</span><span class="sm">' + U.n0(((rc.per_serving || {}).kcal || 0) * (m.servings || 1)) + '</span></div>';
          }).join('') + '</div></div>';
        }).join('') + (mine ? '<div class="row"><button class="btn danger" id="tDel">' + I('trash', 's') + 'Delete template</button></div>' : ''), {}, function () {
        if (mine) $('tDel').onclick = async function () { if (await q(sb.from('plan_templates').delete().eq('id', t.id))) { U.close(); U.toast('Deleted'); A.views.templates(); } };
      });
    });
  };

  /* ---------- Activities ---------- */
  var CAT = { walk: 'Walking', run: 'Running', cycle: 'Cycling', yoga: 'Yoga', strength: 'Strength', dance: 'Dance', sport: 'Sports', home: 'Home', work: 'Work', rest: 'Rest' };
  A.views.activities = function () {
    var cats = {}; S.activities.forEach(function (a) { (cats[a.category] = cats[a.category] || []).push(a); });
    $('main').innerHTML = '<div class="head"><h1>Activities</h1><span class="pill">' + S.activities.length + '</span><span class="sp"></span>' + A.src('COMPENDIUM_2024') + '</div>' +
      Object.keys(cats).map(function (c) {
        return '<div class="card"><div class="card-h"><h2>' + esc(CAT[c] || c) + '</h2></div><div class="tw"><table><thead><tr><th>Activity</th><th class="r">MET</th><th class="r">kcal / 30 min at 60 kg</th><th>Code</th></tr></thead><tbody>' +
          cats[c].map(function (a) { return '<tr><td><b>' + esc(a.display_name) + '</b><div class="xs dim" title="' + esc(a.description) + '">' + esc(a.description.length > 90 ? a.description.slice(0, 90) + '…' : a.description) + '</div></td><td class="r"><b>' + a.met + '</b></td><td class="r">' + E.movementKcal(a.met, 60, 30).gross + '</td><td class="sm dim">' + esc(a.code) + (a.verified_against_source ? ' ' + I('check', 's') : '') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
      }).join('');
  };

  /* ---------- Sources ---------- */
  A.views.sources = async function () {
    var list = Object.keys(S.sources).map(function (k) { return S.sources[k]; }).sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
    var refs = await q(sb.from('nutrient_references').select('*').order('nutrient')) || [], byN = {};
    refs.forEach(function (r) { (byN[r.nutrient] = byN[r.nutrient] || {})[r.sex] = r; });
    var NL = { kcal: 'Energy (EER)', protein_g: 'Protein', calcium_mg: 'Calcium', magnesium_mg: 'Magnesium', iron_mg: 'Iron', zinc_mg: 'Zinc', folate_ug: 'Folate', vit_b12_ug: 'Vitamin B12' };
    var LIC = { open: ['Open', 'pri'], public_domain: ['Public domain', 'pri'], to_verify: ['Licence to confirm', 'gold'], permission_obtained: ['Permission obtained', 'pri'] };
    $('main').innerHTML = '<div class="head"><h1>Sources</h1><span class="pill">' + list.length + '</span></div>' +
      '<div class="card"><div class="card-h"><h2>Reference adults</h2><span class="sp"></span>' + A.src('ICMR_NIN_2020') + '</div><div class="tw"><table><thead><tr><th>Nutrient</th><th class="r">Woman, 55 kg</th><th class="r">Man, 65 kg</th><th>Basis</th></tr></thead><tbody>' +
      Object.keys(byN).map(function (k) { var f = byN[k].female || {}, m = byN[k].male || {}; return '<tr><td><b>' + esc(NL[k] || k) + '</b></td><td class="r">' + esc(f.value) + ' <span class="xs dim">' + esc(f.unit) + '</span></td><td class="r">' + esc(m.value) + ' <span class="xs dim">' + esc(m.unit) + '</span></td><td class="sm">' + esc(f.kind || m.kind) + '</td></tr>'; }).join('') + '</tbody></table></div></div>' +
      '<div class="rgrid" style="margin-top:14px">' + list.map(function (s) {
        var l = LIC[s.licence_status] || [s.licence_status, ''];
        return '<div class="rcard" style="cursor:default"><div class="top"><h3>' + esc(s.title) + '</h3>' + (s.year ? '<span class="pill">' + s.year + '</span>' : '') + '</div><div class="sm mut">' + esc(s.publisher || '') + '</div><div class="row"><span class="pill ' + l[1] + '">' + l[0] + '</span><span class="sp"></span>' +
          (s.url ? '<a class="btn sm" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.citation) + '">Open' + I('chevr', 's') + '</a>' : '') + '</div></div>';
      }).join('') + '</div>';
  };
})();
