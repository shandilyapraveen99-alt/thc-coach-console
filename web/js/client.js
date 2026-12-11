/* Client workspace */
(function () {
  'use strict';
  var A = window.APP, U = window.UI, E = window.Engine, sb = A.sb, S = A.S, q = A.q, one = A.one, $ = U.$, esc = U.esc, I = U.icon, on = A.on;
  var val = U.val, num = U.num;
  var TABS = [['overview', 'Overview'], ['messages', 'Messages'], ['nutrition', 'Nutrition'], ['activity', 'Activity'], ['checkins', 'Check-ins'], ['progress', 'Progress'], ['notes', 'Notes'], ['profile', 'Profile']];
  var ctx, wk = null;

  A.views.client = async function (id, tab) {
    var r = await Promise.all([
      one(sb.from('clients').select('*').eq('id', id).maybeSingle()),
      q(sb.from('enrolments').select('*, programs(name, event_label)').eq('client_id', id).order('created_at', { ascending: false })),
      one(sb.from('client_intake').select('*').eq('client_id', id).maybeSingle()),
      A.roster()
    ]);
    if (!r[0]) { $('main').innerHTML = '<div class="empty">' + I('user', 'l') + 'Client not found<a class="btn" href="#/clients">Back to clients</a></div>'; return; }
    if (!ctx || ctx.id !== id) wk = null;
    ctx = { id: id, cl: r[0], en: (r[1] || [])[0], intake: r[2] || null, ro: (r[3] || []).find(function (x) { return x.client_id === id; }) || { flags: [] } };
    var cl = ctx.cl, en = ctx.en, i = ctx.intake || {}, ro = ctx.ro;
    var meta = [];
    if (en) meta.push('<span class="pill pri">' + esc(en.programs.name) + '</span>', '<span class="pill">' + A.EN_ST[en.status] + '</span>');
    if (i.diet_pref) meta.push('<span class="pill">' + I('leaf', 's') + esc(A.DIET_L[i.diet_pref]) + '</span>');
    if (i.age_years) meta.push('<span class="pill">' + i.age_years + ' y · ' + (i.sex === 'male' ? 'M' : 'F') + '</span>');
    if (ro.paused_today) meta.push('<span class="pill gold">' + I('pause', 's') + 'Paused</span>');
    var tel = String(cl.phone || '').replace(/[^\d+]/g, '');
    $('main').innerHTML =
      '<div class="head" style="margin-bottom:12px"><a class="sm dim row nw" href="#/clients">' + I('chevl', 's') + 'Clients</a></div>' +
      '<div class="chead">' + U.av(cl.full_name, 'l') + '<div><h1>' + esc(cl.full_name) + '</h1><div class="meta">' + meta.join('') + '</div>' +
      (ro.flags && ro.flags.length ? '<div class="meta">' + A.flagPills(ro.flags) + '</div>' : '') + '</div>' +
      '<div class="row nw">' + A.waBtn(cl, '') + (tel ? '<a class="btn ic" href="tel:' + esc(tel) + '" title="Call">' + I('phone', 's') + '</a>' : '') +
      '<button class="btn" id="hNote">' + I('note', 's') + 'Add note</button>' +
      (en && en.event_date ? '<div class="count"><div><div class="big">' + Math.max(0, Math.round((new Date(en.event_date) - new Date(U.istToday())) / 864e5)) + '</div><div class="xs dim">days to go</div></div><div class="sm"><b>' + esc(en.programs.event_label || 'Event') + '</b><div class="dim">' + U.dt(en.event_date) + '</div></div></div>' : '') + '</div></div>' +
      '<nav class="tabs">' + TABS.map(function (t) { return '<a href="#/clients/' + id + '/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav><div id="tab"></div>';
    $('hNote').onclick = function () { A.reviewDrawer(id, cl.full_name, function () { if (tab === 'notes' || tab === 'overview') A.views.client(id, tab); }); };
    var f = { overview: tOverview, messages: tMessages, nutrition: tNutrition, activity: tActivity, checkins: tCheckins, progress: tProgress, notes: tNotes, profile: tProfile }[tab] || tOverview;
    await f();
  };
  function reload(tab) { S.roster = null; return A.views.client(ctx.id, tab); }
  function latestW() { return ctx.ro.latest_weight || (ctx.intake || {}).weight_kg; }
  function prof() { var i = ctx.intake || {}; return { sex: i.sex, age: i.age_years, kg: latestW() ? +latestW() : null, cm: i.height_cm, activity: i.activity_level }; }
  async function curTarget() { var t = await q(sb.from('targets').select('*').eq('client_id', ctx.id).order('created_at', { ascending: false }).limit(1)); return t && t[0]; }
  function card(title, body, act) { return '<div class="card"><div class="card-h"><h2>' + title + '</h2><span class="sp"></span>' + (act || '') + '</div>' + body + '</div>'; }

  /* ---------- Overview ---------- */
  async function tOverview() {
    var r = await Promise.all([
      q(sb.rpc('client_daily', { cid: ctx.id, days: 14 })),
      q(sb.from('measurements').select('measured_on, weight_kg').eq('client_id', ctx.id).not('weight_kg', 'is', null).order('measured_on')),
      curTarget(),
      q(sb.from('meal_logs').select('eaten_at, slot, adherence, kcal_est, description, servings, recipes(name)').eq('client_id', ctx.id).gte('eaten_at', U.istToday() + 'T00:00:00+05:30').order('eaten_at')),
      q(sb.from('reviews').select('kind, summary, created_at, profiles:coach_id(full_name)').eq('client_id', ctx.id).order('created_at', { ascending: false }).limit(1))
    ]);
    var daily = r[0] || [], ms = r[1] || [], t = r[2], today = r[3] || [], last = (r[4] || [])[0], ro = ctx.ro;
    var w0 = ro.first_weight, w1 = ro.latest_weight, d = w0 != null && w1 != null ? w1 - w0 : null;
    var red = (ro.flags || []).filter(function (f) { return (A.FLAG[f] || [])[2] === 3; });
    var tk = today.reduce(function (s, l) { return s + (+l.kcal_est || 0); }, 0);
    $('tab').innerHTML = (red.length ? '<div class="alert" style="margin-bottom:14px">' + I('alert') + '<div>' + red.map(function (f) { return esc(A.FLAG[f][0]); }).join(' · ') + '</div><span class="sp"></span><a class="btn sm" href="#/clients/' + ctx.id + '/profile">Review</a></div>' : '') +
      '<div class="grid g4">' + A.kpi('scale', 'pri', w1 == null ? '—' : U.n1(w1) + ' kg', d == null ? 'Current weight' : (d <= 0 ? '' : '+') + U.n1(d) + ' kg since start') +
      A.kpi('trend', ro.weekly_rate_kg != null && ro.weekly_rate_kg <= -1 ? 'red' : 'blue', ro.weekly_rate_kg == null ? '—' : (ro.weekly_rate_kg > 0 ? '+' : '') + U.n1(ro.weekly_rate_kg), 'kg per week') +
      A.kpi('check', 'pri', ro.adherence_7d == null ? '—' : ro.adherence_7d + '%', 'On plan, 7 days') + A.kpi('flame', 'gold', ro.streak || 0, 'Day streak') + '</div>' +
      '<div class="grid g-main" style="margin-top:14px"><div class="stack">' +
      card('Calories, last 14 days', '<div id="chK"></div><div class="legend" style="margin-top:8px"><span><i style="background:var(--pri)"></i>Within target</span><span><i style="background:var(--gold)"></i>Above target</span>' + (t ? '<span><i style="background:var(--ink);height:2px;vertical-align:3px"></i>Target ' + U.n0(t.kcal) + '</span>' : '') + '</div>') +
      card('Weight', '<div id="chW"></div>', '<a class="btn ghost sm" href="#/clients/' + ctx.id + '/progress">Progress' + I('chevr', 's') + '</a>') + '</div>' +
      '<div class="stack">' + card('Today', '<div class="row" style="margin-bottom:10px"><b style="font-size:22px">' + U.n0(tk) + '</b><span class="mut">' + (t ? '/ ' + U.n0(t.kcal) + ' kcal' : 'kcal') + '</span></div>' +
        (t ? '<div class="mbar" style="margin-bottom:12px"><b class="' + (tk > t.kcal * 1.05 ? 'over' : '') + '" style="width:' + Math.min(100, tk / t.kcal * 100) + '%"></b></div>' : '') +
        (today.length ? '<div class="feed">' + today.map(function (l) { return '<div class="it"><span class="ic tone-' + (l.adherence === 'skipped' ? 'red' : l.adherence === 'as_planned' || l.adherence === 'swapped' ? 'pri' : 'gold') + '">' + I('utensils', 's') + '</span><div class="sp"><b>' + esc(A.SLOT[l.slot] || 'Meal') + '</b><div class="sm mut">' + esc(l.recipes ? l.recipes.name : l.description || '') + '</div></div><span class="sm">' + (l.adherence === 'skipped' ? 'Skipped' : U.n0(l.kcal_est)) + '</span></div>'; }).join('') + '</div>' : '<div class="empty sm">No meals logged today</div>'), '<button class="btn sm" id="oLog">' + I('plus', 's') + 'Log meal</button>') +
      card('Targets', t ? '<div class="mstats"><div><b>' + U.n0(t.kcal) + '</b><span>kcal</span></div><div><b>' + t.protein_g + '</b><span>protein g</span></div><div><b>' + (t.water_l || '—') + '</b><span>water L</span></div><div><b>' + (t.steps_per_day ? U.n0(t.steps_per_day / 1000) + 'k' : '—') + '</b><span>steps</span></div></div>' : '<div class="empty sm">Not set<a class="btn sm pri" href="#/clients/' + ctx.id + '/nutrition">Set targets</a></div>') +
      card('Latest note', last ? '<div class="sm dim" style="margin-bottom:6px">' + U.dtime(last.created_at) + ' · ' + esc(last.profiles ? last.profiles.full_name : '') + '</div><div style="white-space:pre-wrap">' + esc(last.summary) + '</div>' : '<div class="empty sm">No notes yet</div>', '<a class="btn ghost sm" href="#/clients/' + ctx.id + '/notes">All' + I('chevr', 's') + '</a>') + '</div></div>';
    U.bars($('chK'), daily.map(function (x) { return { l: U.dshort(x.day), v: x.kcal ? +x.kcal : 0, t: t ? t.kcal : null }; }), { unit: ' kcal', min: t ? t.kcal : 1 });
    U.line($('chW'), ms.map(function (m) { return { x: m.measured_on, y: m.weight_kg }; }), { goal: ctx.en && ctx.en.goal_weight_kg, unit: ' kg' });
    $('oLog').onclick = function () { mealDrawer(function () { reload('overview'); }); };
  }

  /* ---------- Messages ---------- */
  async function tMessages() {
    var list = await q(sb.from('messages').select('*').eq('client_id', ctx.id).order('created_at').limit(300)) || [];
    $('tab').innerHTML = '<div class="card" style="max-width:760px"><div class="thread">' + (list.length ? list.map(function (m) { return '<div class="bub ' + (m.from_staff ? 'me' : 'them') + '"><div>' + esc(m.body) + '</div><span>' + U.dtime(m.created_at) + (m.from_staff && m.read_at ? ' · Read' : '') + '</span></div>'; }).join('') : '<div class="empty sm">No messages yet</div>') + '</div>' +
      '<div class="row" style="margin-top:12px;align-items:flex-end"><textarea id="cmT" rows="2" maxlength="2000" placeholder="Write to ' + esc(ctx.cl.full_name.split(' ')[0]) + '" style="flex:1"></textarea><button class="btn pri" id="cmGo">' + I('send', 's') + 'Send</button></div></div>';
    var ids = list.filter(function (m) { return !m.from_staff && !m.read_at; }).map(function (m) { return m.id; });
    if (ids.length) { await sb.from('messages').update({ read_at: new Date().toISOString() }).in('id', ids); S.roster = null; }
    $('cmGo').onclick = async function () { var b = val('cmT'); if (!b) return; if (await q(sb.from('messages').insert({ client_id: ctx.id, body: b }))) tMessages(); };
  }

  /* ---------- Nutrition ---------- */
  async function tNutrition() {
    var r = await Promise.all([curTarget(), q(sb.from('meal_logs').select('*, recipes(name)').eq('client_id', ctx.id).order('eaten_at', { ascending: false }).limit(40))]);
    var t = r[0], logs = r[1] || [];
    $('tab').innerHTML = card('Targets', t ? '<div class="grid g4" style="grid-template-columns:repeat(6,minmax(0,1fr))">' +
        [['Energy', U.n0(t.kcal), 'kcal / day'], ['Protein', t.protein_g, 'g / day'], ['Fat', t.fat_g || '—', 'g / day'], ['Water', t.water_l || '—', 'L / day'], ['Steps', t.steps_per_day ? U.n0(t.steps_per_day) : '—', 'per day'], ['Active', t.active_minutes_per_week || '—', 'min / week']].map(function (x) { return '<div><div class="xs dim">' + x[0] + '</div><div style="font-size:20px;font-weight:800">' + x[1] + '</div><div class="xs dim">' + x[2] + '</div></div>'; }).join('') + '</div>' +
        '<div class="sm dim" style="margin-top:12px">Requirement ' + U.n0(t.basis.tdee_kcal) + ' kcal · deficit ' + U.n0(t.basis.checked_deficit_kcal) + ' kcal · set ' + U.dt(t.created_at) + ' ' + A.src('ICMR_NIN_2020') + '</div>'
        : '<div class="empty">' + I('target', 'l') + 'No targets set</div>',
        '<button class="btn sm" id="tHist">' + I('clock', 's') + 'History</button><button class="btn sm pri" id="tSet">' + I('target', 's') + (t ? 'Update' : 'Set targets') + '</button>') +
      '<div class="card"><div id="plan"></div></div>' +
      card('Meal log', logs.length ? '<div class="tw"><table><thead><tr><th>When</th><th>Meal</th><th>Food</th><th>Result</th><th class="r">kcal</th><th>By</th></tr></thead><tbody>' +
        logs.map(function (l) {
          var ad = { as_planned: ['As planned', 'pri'], swapped: ['Swapped', 'blue'], skipped: ['Skipped', 'red'], extra: ['Extra', 'gold'], unplanned: ['Unplanned', 'gold'] }[l.adherence];
          return '<tr><td class="sm">' + U.dtime(l.eaten_at) + '</td><td>' + esc(A.SLOT[l.slot] || '—') + '</td><td>' + esc(l.recipes ? l.recipes.name : l.description || '—') + (l.servings && +l.servings !== 1 ? ' <span class="dim">×' + l.servings + '</span>' : '') + '</td><td><span class="pill ' + ad[1] + '">' + ad[0] + '</span></td><td class="r">' + U.n0(l.kcal_est) + '</td><td class="sm dim">' + by(l) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty sm">No meals logged</div>', '<button class="btn sm" id="nLog">' + I('plus', 's') + 'Log meal</button>');
    $('tSet').onclick = targetsDrawer; $('tHist').onclick = targetsHistory;
    $('nLog').onclick = function () { mealDrawer(function () { reload('nutrition'); }); };
    await planBox(t);
  }
  function by(l) { return l.recorded_by && ctx.cl.auth_user_id && l.recorded_by === ctx.cl.auth_user_id ? 'Client' : 'Coach'; }

  function targetsDrawer() {
    var p = prof(), e = E.energy(p);
    if (!e) { U.toast('Complete age, sex, weight and activity level in Profile first', true); return; }
    U.open(U.dhead('Targets') +
      '<div class="mstats"><div><b>' + U.n0(e.bmr_kcal) + '</b><span>BMR</span></div><div><b>' + e.pal + '</b><span>PAL</span></div><div><b>' + U.n0(e.tdee_kcal) + '</b><span>Requirement</span></div><div><b>' + U.n1(p.kg) + '</b><span>kg</span></div></div>' +
      '<div class="xs dim">' + esc(p.sex === 'male' ? 'Male' : 'Female') + ', ' + p.age + ' y, ' + esc(E.PAL_LABEL[p.activity]) + ' ' + A.src('ICMR_NIN_2020') + A.src('FAO_WHO_UNU_2004') + '</div>' +
      '<label class="f">Deficit<div class="seg" id="tfDef">' + [0, 250, 500, 750].map(function (d) { return '<button type="button" data-d="' + d + '" class="' + (d === 500 ? 'on' : '') + '">' + (d ? '−' + d : 'Maintain') + '</button>'; }).join('') + '</div></label>' +
      '<div class="grid g2"><label class="f">Energy (kcal/day)<input id="tfK" type="number" step="10"></label><label class="f">Protein (g/day)<input id="tfP" type="number"></label>' +
      '<label class="f">Fat (g/day)<input id="tfF" type="number"></label><label class="f">Water (L/day)<input id="tfWa" type="number" step="0.1" value="2.5"></label>' +
      '<label class="f">Steps per day<input id="tfSt" type="number" step="500" value="8000"></label><label class="f">Active min / week ' + A.src('WHO_PA_2020') + '<input id="tfAm" type="number" step="10" value="150"></label></div>' +
      '<label class="f">Reason<input id="tfR"></label><div id="tfChk" class="stack"></div>' +
      '<div class="row"><span class="xs dim">Floor ' + E.SAFETY.floorKcal[p.sex] + ' kcal · max deficit ' + E.SAFETY.maxDeficit + ' · protein ≥ ' + Math.ceil(E.SAFETY.proteinRdaPerKg * p.kg) + ' g ' + A.src('AHA_ACC_TOS_2013') + '</span><span class="sp"></span><button class="btn pri" id="tfGo">Save targets</button></div>', {}, function () {
      var def = 500;
      function check() { var errs = E.checkTargets({ kcal: num('tfK'), protein_g: num('tfP') }, p); $('tfChk').innerHTML = errs.map(function (x) { return '<div class="alert">' + I('alert', 's') + esc(x) + '</div>'; }).join(''); $('tfGo').disabled = !!errs.length; }
      function suggest() { var s = E.suggestTargets(p, def); $('tfK').value = s.kcal; $('tfP').value = s.protein_g; check(); }
      on('[data-d]', 'click', function (b) { def = +b.dataset.d; [].forEach.call($('tfDef').children, function (x) { x.classList.toggle('on', x === b); }); suggest(); });
      $('tfK').oninput = check; $('tfP').oninput = check; suggest();
      $('tfGo').onclick = async function () {
        var s = E.suggestTargets(p, def);
        var row = { client_id: ctx.id, kcal: num('tfK'), protein_g: num('tfP'), fat_g: num('tfF'), water_l: num('tfWa'), steps_per_day: num('tfSt'), active_minutes_per_week: num('tfAm'), reason: val('tfR'), basis: s.basis };
        if (await q(sb.from('targets').insert(row))) { U.close(); U.toast('Targets saved'); reload('nutrition'); }
      };
    });
  }
  async function targetsHistory() {
    var h = await q(sb.from('targets').select('*, profiles:set_by(full_name)').eq('client_id', ctx.id).order('created_at', { ascending: false })) || [];
    U.open(U.dhead('Target history') + (h.length ? '<div class="feed">' + h.map(function (t) {
      return '<div class="it"><span class="ic tone-pri">' + I('target', 's') + '</span><div class="sp"><b>' + U.n0(t.kcal) + ' kcal · ' + t.protein_g + ' g protein</b><div class="sm mut">' + U.dt(t.created_at) + ' · ' + esc(t.profiles ? t.profiles.full_name : '') + '</div>' + (t.reason ? '<div class="sm">' + esc(t.reason) + '</div>' : '') + '</div><span class="xs dim">−' + U.n0(t.basis.checked_deficit_kcal) + '</span></div>';
    }).join('') + '</div>' : '<div class="empty">None yet</div>'));
  }

  /* ---------- Plan builder ---------- */
  async function planBox(t) {
    if (!wk) wk = U.monday(U.istToday());
    var r = await Promise.all([
      q(sb.from('plans').select('*').eq('client_id', ctx.id).order('created_at', { ascending: false })),
      q(sb.from('plan_templates').select('id, name, kcal_per_day, meals, sessions').order('name'))
    ]);
    var plans = r[0] || [], tpls = r[1] || [];
    var wkPlans = plans.filter(function (p) { return p.week_start === wk; });
    var p = wkPlans.find(function (x) { return x.status !== 'archived'; }) || wkPlans[0];
    var prev = plans.find(function (x) { return x.week_start === U.addDays(wk, -7) && x.status !== 'archived'; }) || plans.find(function (x) { return x.week_start === U.addDays(wk, -7); });
    var head = '<div class="card-h"><button class="btn ghost sm ic" id="wPrev" aria-label="Previous week">' + I('chevl', 's') + '</button><h2>Week of ' + U.dt(wk) + '</h2><button class="btn ghost sm ic" id="wNext" aria-label="Next week">' + I('chevr', 's') + '</button>' +
      (wk !== U.monday(U.istToday()) ? '<button class="btn ghost sm" id="wNow">This week</button>' : '') + (p ? A.planPill(p.status) : '') + '<span class="sp"></span>';
    if (!p) {
      $('plan').innerHTML = head + '</div><div class="empty">' + I('cal', 'l') + 'No plan for this week' +
        (t ? '<div class="row"><button class="btn pri" id="pNew">' + I('plus', 's') + 'Start plan</button>' + (tpls.length ? '<button class="btn" id="pTpl">' + I('layers', 's') + 'From template</button>' : '') + (prev ? '<button class="btn" id="pPrev">' + I('copy', 's') + 'Copy previous week</button>' : '') + '</div>'
          : '<span class="sm">Set targets first</span>') + '</div>';
      bindWeek();
      if (!t) return;
      $('pNew').onclick = async function () { if (await newPlan(t)) planBox(t); };
      if ($('pTpl')) $('pTpl').onclick = function () { pickTemplate(tpls, async function (tp) { var np = await newPlan(t); if (np) { await applyTemplate(np.id, tp); planBox(t); } }); };
      if ($('pPrev')) $('pPrev').onclick = async function () { await copyPlan(prev, wk, t); planBox(t); };
      return;
    }
    var meals = await q(sb.from('plan_meals').select('*, recipes(id, name, per_serving, diet_tags, status)').eq('plan_id', p.id)) || [];
    var sessions = await q(sb.from('plan_sessions').select('*').eq('plan_id', p.id).order('position')) || [];
    var draft = p.status === 'draft', tg = p.target_id && t && p.target_id === t.id ? t : (await one(sb.from('targets').select('*').eq('id', p.target_id).maybeSingle())) || t || {};
    var diet = (ctx.intake || {}).diet_pref, today = U.istToday();
    PC.t = tg && tg.kcal ? tg : null; PC.diet = diet;
    var base = ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner'];
    var used = A.SLOTS.filter(function (s) { return base.indexOf(s[0]) >= 0 || meals.some(function (m) { return m.slot === s[0]; }); });
    var tot = [0, 1, 2, 3, 4, 5, 6].map(function () { return { k: 0, p: 0 }; });
    meals.forEach(function (m) { var ps = m.recipes.per_serving || {}; tot[m.day_index].k += (ps.kcal || 0) * m.servings; tot[m.day_index].p += (ps.protein_g || 0) * m.servings; });
    var bad = meals.filter(function (m) { return A.conflicts(diet, m.recipes.diet_tags).length || m.recipes.status !== 'approved'; });
    var acts = draft ? '<button class="btn sm" id="pFill">' + I('plus', 's') + 'Fill empty</button><button class="btn sm" id="pSwaps"' + (meals.length ? '' : ' disabled') + '>' + I('copy', 's') + 'Auto swaps</button><button class="btn sm" id="pTpl" ' + (tpls.length ? '' : 'disabled') + '>' + I('layers', 's') + 'Apply template</button><button class="btn sm" id="pSaveT"' + (meals.length ? '' : ' disabled') + '>' + I('star', 's') + 'Save as template</button><button class="btn sm ghost ic" id="pDel" title="Delete">' + I('trash', 's') + '</button><button class="btn sm pri" id="pApprove"' + (meals.length ? '' : ' disabled') + '>' + I('check', 's') + 'Mark ready</button>'
      : p.status === 'approved' ? '<button class="btn sm" id="pEdit">' + I('edit', 's') + 'Edit</button><button class="btn sm pri" id="pPublish">' + I('send', 's') + 'Send to client</button>'
      : p.status === 'published' ? '<button class="btn sm" id="pSaveT">' + I('star', 's') + 'Save as template</button><button class="btn sm" id="pCopy">' + I('copy', 's') + 'Copy to next week</button><button class="btn sm" id="pArchive">Archive</button>'
      : '<button class="btn sm" id="pCopy">' + I('copy', 's') + 'Copy to next week</button>';
    var h = head + acts + '</div>' +
      (bad.length ? '<div class="alert" style="margin-bottom:12px">' + I('alert', 's') + bad.length + ' meal(s) do not match the food preference or are not approved</div>' : '') +
      (p.status === 'published' ? '<div class="sm dim" style="margin-bottom:10px">' + I('send', 's') + ' Sent ' + U.dtime(p.published_at) + '</div>' : '') +
      '<div class="tw"><div class="plan"><div class="h"></div>' + U.DAYS_PLACEHOLDER;
    h = h.replace(U.DAYS_PLACEHOLDER, A.DAYS.map(function (d, i) { var dd = U.addDays(p.week_start, i); return '<div class="h' + (dd === today ? ' today' : '') + '"><span>' + d + ' ' + dd.slice(8) + '</span>' + (draft && tot[i].k ? '<button class="btn ghost sm ic" data-cpday="' + i + '" title="Copy day">' + I('copy', 's') + '</button>' : '') + '</div>'; }).join(''));
    used.forEach(function (s) {
      h += '<div class="h">' + s[1] + (slotTarget(s[0]) ? '<div class="xs dim" style="font-weight:600">' + U.n0(slotTarget(s[0])) + ' kcal</div>' : '') + '</div>';
      for (var d = 0; d < 7; d++) {
        h += '<div class="cell">' + meals.filter(function (m) { return m.day_index === d && m.slot === s[0]; }).map(function (m) {
          var ps = m.recipes.per_serving || {}, c = A.conflicts(diet, m.recipes.diet_tags).length || m.recipes.status !== 'approved';
          return '<div class="meal' + (c ? ' bad' : '') + '" data-meal="' + m.id + '" style="cursor:pointer"><span><b>' + esc(m.recipes.name) + '</b><span class="xs dim">' + (+m.servings !== 1 ? m.servings + '× · ' : '') + U.n0((ps.kcal || 0) * m.servings) + ' kcal' + (m.alternative_recipe_ids.length ? ' · ' + m.alternative_recipe_ids.length + ' swap' + (m.alternative_recipe_ids.length > 1 ? 's' : '') : '') + '</span></span>' +
            (draft ? '<button class="x" data-rm="' + m.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>';
        }).join('') + (draft ? '<button class="add" data-add="' + d + '|' + s[0] + '">+ Add</button>' : '') + '</div>';
      }
    });
    h += '<div class="h">Workout</div>';
    for (var wd = 0; wd < 7; wd++) {
      h += '<div class="cell">' + sessions.filter(function (x) { return x.day_index === wd; }).map(function (x) {
        return '<div class="meal wk" data-sess="' + x.id + '" style="cursor:pointer"><span><b>' + esc(x.title) + '</b><span class="xs dim">' + (x.minutes ? x.minutes + ' min' : '') + (x.intensity ? ' · ' + x.intensity : '') + '</span></span>' +
          (draft ? '<button class="x" data-srm="' + x.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>';
      }).join('') + (draft ? '<button class="add" data-sadd="' + wd + '">+ Workout</button>' : '') + '</div>';
    }
    h += '<div class="h">Total</div>' + tot.map(function (x) {
      var pct = tg.kcal ? Math.min(100, x.k / tg.kcal * 100) : 0;
      return '<div class="daytot"><b>' + U.n0(x.k) + '</b> <span class="dim">kcal</span> · <b>' + U.n0(x.p) + '</b> <span class="dim">g P</span><div class="mbar"><b class="' + (x.k > (tg.kcal || 0) * 1.05 ? 'over' : '') + '" style="width:' + pct + '%"></b></div></div>';
    }).join('') + '</div></div>' +
      (draft ? '<div class="row" style="margin-top:10px"><select id="pSlot" style="width:auto;height:34px"><option value="">Add a meal slot</option>' + U.opt(A.SLOTS.filter(function (s) { return used.indexOf(s) < 0; })) + '</select></div>' : '') +
      '<div class="grid g2" style="margin-top:14px"><label class="f">Note to client<textarea id="pNote"' + (draft ? '' : ' disabled') + '>' + esc(p.coach_note) + '</textarea></label><label class="f">Movement for the week<textarea id="pMove"' + (draft ? '' : ' disabled') + '>' + esc(p.movement_note) + '</textarea></label></div>';
    $('plan').innerHTML = h;
    bindWeek();
    var again = function () { planBox(t); };
    async function setSt(st, msg) { if (await q(sb.from('plans').update({ status: st }).eq('id', p.id))) { U.toast(msg); S.roster = null; again(); } }
    if ($('pApprove')) $('pApprove').onclick = async function () { await saveNotes(); setSt('approved', 'Marked ready'); };
    if ($('pPublish')) $('pPublish').onclick = async function () { if (await U.confirm('Send plan to ' + ctx.cl.full_name + '?', 'Week of ' + U.dt(p.week_start), 'Send')) setSt('published', 'Sent to client'); };
    if ($('pEdit')) $('pEdit').onclick = function () { setSt('draft', 'Back to editing'); };
    if ($('pArchive')) $('pArchive').onclick = async function () { if (await U.confirm('Archive this plan?', '', 'Archive')) setSt('archived', 'Archived'); };
    if ($('pDel')) $('pDel').onclick = async function () { if (await U.confirm('Delete this plan?', '', 'Delete', true) && await q(sb.from('plans').delete().eq('id', p.id))) { U.toast('Deleted'); again(); } };
    if ($('pCopy')) $('pCopy').onclick = async function () { var np = await copyPlan(Object.assign({ meals: meals, sessions: sessions }, p), U.addDays(p.week_start, 7), t); if (np) { wk = np.week_start; again(); } };
    if ($('pTpl')) $('pTpl').onclick = function () { pickTemplate(tpls, async function (tp) { await applyTemplate(p.id, tp); again(); }); };
    if ($('pSaveT')) $('pSaveT').onclick = function () { saveTemplate(meals, tot, sessions); };
    async function saveNotes() { if (draft && (val('pNote') !== (p.coach_note || null) || val('pMove') !== (p.movement_note || null))) { if (await q(sb.from('plans').update({ coach_note: val('pNote'), movement_note: val('pMove') }).eq('id', p.id))) { p.coach_note = val('pNote'); p.movement_note = val('pMove'); } } }
    if (draft) { $('pNote').onblur = saveNotes; $('pMove').onblur = saveNotes; }
    if ($('pFill')) $('pFill').onclick = function () { fillWeek(p.id, meals, again); };
    if ($('pSwaps')) $('pSwaps').onclick = function () { autoSwaps(meals, again); };
    if ($('pSlot')) $('pSlot').onchange = function () { if (this.value) pickRecipe(p.id, 0, this.value, again); };
    on('[data-rm]', 'click', async function (b, e) { e.stopPropagation(); if (await q(sb.from('plan_meals').delete().eq('id', b.dataset.rm))) again(); });
    on('[data-add]', 'click', function (b) { var a = b.dataset.add.split('|'); pickRecipe(p.id, +a[0], a[1], again); });
    on('[data-cpday]', 'click', function (b) { copyDay(p.id, +b.dataset.cpday, meals, again, sessions); });
    on('[data-srm]', 'click', async function (b, e) { e.stopPropagation(); if (await q(sb.from('plan_sessions').delete().eq('id', b.dataset.srm))) again(); });
    on('[data-sadd]', 'click', function (b) { sessionDrawer(p.id, +b.dataset.sadd, null, true, again); });
    on('[data-sess]', 'click', function (el) { sessionDrawer(p.id, null, sessions.find(function (x) { return x.id === el.dataset.sess; }), draft, again); });
    on('[data-meal]', 'click', function (el) { mealEdit(meals.find(function (m) { return m.id === el.dataset.meal; }), draft, again); });
  }
  U.DAYS_PLACEHOLDER = '<!--days-->';
  function bindWeek() {
    var t0 = function () { tNutritionPlanOnly(); };
    $('wPrev').onclick = function () { wk = U.addDays(wk, -7); t0(); };
    $('wNext').onclick = function () { wk = U.addDays(wk, 7); t0(); };
    if ($('wNow')) $('wNow').onclick = function () { wk = U.monday(U.istToday()); t0(); };
  }
  async function tNutritionPlanOnly() { planBox(await curTarget()); }
  async function newPlan(t) { return await q(sb.from('plans').insert({ client_id: ctx.id, week_start: wk, target_id: t.id }).select().single()); }
  async function copyPlan(src, week, t) {
    if (!t) { U.toast('Set targets first', true); return null; }
    var meals = src.meals || await q(sb.from('plan_meals').select('*').eq('plan_id', src.id)) || [];
    var np = await q(sb.from('plans').insert({ client_id: ctx.id, week_start: week, target_id: t.id, coach_note: src.coach_note, movement_note: src.movement_note }).select().single());
    if (!np) return null;
    if (meals.length && !(await q(sb.from('plan_meals').insert(meals.map(function (m) { return { plan_id: np.id, day_index: m.day_index, slot: m.slot, recipe_id: m.recipe_id, servings: m.servings, alternative_recipe_ids: m.alternative_recipe_ids, note: m.note }; }))))) return np;
    var ss = src.sessions || await q(sb.from('plan_sessions').select('*').eq('plan_id', src.id)) || [];
    if (ss.length) await q(sb.from('plan_sessions').insert(ss.map(sessRow(np.id))));
    U.toast('Copied to week of ' + U.dt(week)); return np;
  }
  function sessRow(pid) { return function (x) { return { plan_id: pid, day_index: x.day_index, activity_code: x.activity_code || null, title: x.title, minutes: x.minutes || null, intensity: x.intensity || null, details: x.details || null, position: x.position || 0 }; }; }
  function sessionDrawer(pid, day, x, edit, done) {
    x = x || { day_index: day };
    var acts = S.activities;
    U.open(U.dhead(x.id ? x.title : 'Workout · ' + A.DAYS[day]) +
      '<label class="f">Activity<select id="sxA"' + (edit ? '' : ' disabled') + '><option value="">Custom</option>' + U.opt(acts.map(function (a) { return [a.code, a.display_name]; }), x.activity_code) + '</select></label>' +
      '<label class="f">Title<input id="sxT" maxlength="120" value="' + esc(x.title) + '"' + (edit ? '' : ' disabled') + ' placeholder="e.g. Brisk walk, lower-body strength"></label>' +
      '<div class="grid g2"><label class="f">Minutes<input id="sxM" type="number" min="1" max="300" value="' + esc(x.minutes) + '"' + (edit ? '' : ' disabled') + '></label><label class="f">Intensity<select id="sxI"' + (edit ? '' : ' disabled') + '><option value=""></option>' + U.opt([['easy', 'Easy'], ['moderate', 'Moderate'], ['hard', 'Hard']], x.intensity) + '</select></label></div>' +
      '<label class="f">Details<textarea id="sxD" rows="5" maxlength="2000"' + (edit ? '' : ' disabled') + ' placeholder="Sets, reps, rest, cues">' + esc(x.details) + '</textarea></label>' +
      (edit && !x.id ? '<label class="f">Repeat<select id="sxR">' + U.opt([['one', 'This day'], ['mwf', 'Mon, Wed, Fri'], ['tts', 'Tue, Thu, Sat'], ['wk', 'Mon–Fri'], ['all', 'Every day']]) + '</select></label>' : '') +
      (edit ? '<div class="row">' + (x.id ? '<button class="btn danger" id="sxDel">' + I('trash', 's') + 'Remove</button>' : '') + '<span class="sp"></span><button class="btn pri" id="sxGo">Save</button></div>' : ''), {}, function () {
      if (!edit) return;
      $('sxA').onchange = function () { var a = acts.find(function (y) { return y.code === $('sxA').value; }); if (a && !val('sxT')) $('sxT').value = a.display_name; };
      $('sxGo').onclick = async function () {
        if (!val('sxT')) return $('sxT').reportValidity();
        var row = { activity_code: val('sxA'), title: val('sxT'), minutes: num('sxM'), intensity: val('sxI'), details: val('sxD') };
        if (x.id) { if (await q(sb.from('plan_sessions').update(row).eq('id', x.id))) { U.close(); done(); } return; }
        var rp = val('sxR'), days = rp === 'all' ? [0, 1, 2, 3, 4, 5, 6] : rp === 'wk' ? [0, 1, 2, 3, 4] : rp === 'mwf' ? [0, 2, 4] : rp === 'tts' ? [1, 3, 5] : [day];
        if (await q(sb.from('plan_sessions').insert(days.map(function (d) { return Object.assign({ plan_id: pid, day_index: d }, row); })))) { U.close(); done(); }
      };
      if ($('sxDel')) $('sxDel').onclick = async function () { if (await q(sb.from('plan_sessions').delete().eq('id', x.id))) { U.close(); done(); } };
    });
  }
  function pickTemplate(tpls, cb) {
    U.open(U.dhead('Apply template') + '<div class="res">' + tpls.map(function (t) { return '<button data-t="' + t.id + '"><span class="score tone-gold" style="width:36px;height:36px">' + I('layers', 's') + '</span><span class="sp"><b>' + esc(t.name) + '</b><div class="xs dim">' + (t.meals || []).length + ' meals · ' + (t.sessions || []).length + ' workouts</div></span><span class="sm">' + U.n0(t.kcal_per_day) + ' kcal/day</span></button>'; }).join('') + '</div>', {}, function () {
      on('[data-t]', 'click', function (b) { U.close(); cb(tpls.find(function (x) { return x.id === b.dataset.t; })); }, $('layer'));
    });
  }
  async function applyTemplate(pid, tp) {
    var ids = (tp.meals || []).map(function (m) { return m.recipe_id; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (!ids.length && !(tp.sessions || []).length) return;
    var recs = await q(sb.from('recipes').select('id, status, diet_tags').in('id', ids)) || [], ok = {};
    recs.forEach(function (r) { if (r.status === 'approved' && !A.conflicts((ctx.intake || {}).diet_pref, r.diet_tags).length) ok[r.id] = 1; });
    var rows = tp.meals.filter(function (m) { return ok[m.recipe_id]; }).map(function (m) { return { plan_id: pid, day_index: m.day_index, slot: m.slot, recipe_id: m.recipe_id, servings: m.servings || 1, alternative_recipe_ids: (m.alternative_recipe_ids || []).filter(function (x) { return ok[x]; }), note: m.note || null }; });
    if (rows.length && !(await q(sb.from('plan_meals').insert(rows)))) return;
    if ((tp.sessions || []).length) await q(sb.from('plan_sessions').insert(tp.sessions.map(sessRow(pid))));
    var skipped = tp.meals.length - rows.length;
    U.toast(rows.length + ' meals added' + (skipped ? ', ' + skipped + ' skipped' : ''), !!skipped && !rows.length);
  }
  function saveTemplate(meals, tot, sessions) {
    var days = tot.filter(function (x) { return x.k > 0; });
    U.open(U.dhead('Save as template') + '<label class="f">Name<input id="stN" required></label><label class="f">Description<textarea id="stD" rows="3"></textarea></label>' +
      '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="stGo">Save</button></div>', { center: true }, function () {
      $('stGo').onclick = async function () {
        if (!val('stN')) return $('stN').reportValidity();
        var row = { name: val('stN'), description: val('stD'), kcal_per_day: days.length ? Math.round(days.reduce(function (s, x) { return s + x.k; }, 0) / days.length) : null,
          meals: meals.map(function (m) { return { day_index: m.day_index, slot: m.slot, recipe_id: m.recipe_id, servings: +m.servings, alternative_recipe_ids: m.alternative_recipe_ids, note: m.note }; }),
          sessions: (sessions || []).map(function (x) { return { day_index: x.day_index, activity_code: x.activity_code, title: x.title, minutes: x.minutes, intensity: x.intensity, details: x.details, position: x.position }; }) };
        if (await q(sb.from('plan_templates').insert(row))) { U.close(); U.toast('Template saved'); }
      };
    });
  }
  function copyDay(pid, from, meals, done, sessions) {
    var srcS = (sessions || []).filter(function (x) { return x.day_index === from; });
    var src = meals.filter(function (m) { return m.day_index === from; });
    U.open(U.dhead('Copy ' + A.DAYS[from] + ' to') + '<div class="row">' + A.DAYS.map(function (d, i) { return i === from ? '' : '<label class="pill" style="padding:8px 12px;cursor:pointer"><input type="checkbox" data-cd="' + i + '"> ' + d + '</label>'; }).join('') + '</div>' +
      '<label class="row nw sm"><input type="checkbox" id="cdRep" checked> Replace existing meals on those days</label><div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="cdGo">Copy day</button></div>', { center: true }, function () {
      $('cdGo').onclick = async function () {
        var to = [].map.call(document.querySelectorAll('[data-cd]:checked'), function (x) { return +x.dataset.cd; }); if (!to.length) return;
        if ($('cdRep').checked) { var del = meals.filter(function (m) { return to.indexOf(m.day_index) >= 0; }).map(function (m) { return m.id; }); if (del.length && !(await q(sb.from('plan_meals').delete().in('id', del)))) return; }
        var rows = []; to.forEach(function (d) { src.forEach(function (m) { rows.push({ plan_id: pid, day_index: d, slot: m.slot, recipe_id: m.recipe_id, servings: m.servings, alternative_recipe_ids: m.alternative_recipe_ids, note: m.note }); }); });
        if (rows.length && !(await q(sb.from('plan_meals').insert(rows)))) return;
        if (srcS.length) { if ($('cdRep').checked) { var dS = (sessions || []).filter(function (x) { return to.indexOf(x.day_index) >= 0; }).map(function (x) { return x.id; }); if (dS.length) await q(sb.from('plan_sessions').delete().in('id', dS)); }
          var sr = []; to.forEach(function (d) { srcS.forEach(function (x) { sr.push(Object.assign(sessRow(pid)(x), { day_index: d })); }); }); await q(sb.from('plan_sessions').insert(sr)); }
        U.close(); U.toast('Copied'); done();
      };
    });
  }
  /* ---------- recipe matching: slot targets, portions and equivalents ---------- */
  var SHARE = { breakfast: 0.25, mid_morning: 0.1, lunch: 0.3, evening_snack: 0.1, dinner: 0.25, on_waking: 0.03, before_bed: 0.05, pre_workout: 0.08, post_workout: 0.1, travel: 0.25 };
  var PC = { t: null, diet: null, recipes: null };
  async function approvedRecipes(force) {
    if (!PC.recipes || force) PC.recipes = await q(sb.from('recipes').select('id, name, cuisine, meal_slots, per_serving, nutrition_score, diet_tags').eq('status', 'approved').order('name')) || [];
    return PC.recipes;
  }
  function slotTarget(slot) { return PC.t && PC.t.kcal ? Math.round(PC.t.kcal * (SHARE[slot] || 0.1)) : null; }
  function portion(r, target) { var k = (r.per_serving || {}).kcal; if (!k || !target) return 1; return Math.max(0.5, Math.min(2.5, Math.round(target / k * 2) / 2)); }
  function nut(r, sv) { var p = r.per_serving || {}; sv = sv || 1; return { k: (p.kcal || 0) * sv, p: (p.protein_g || 0) * sv, c: (p.carb_g || 0) * sv, f: (p.fat_g || 0) * sv }; }
  // Equivalent = same meal slot, safe for the diet, energy within ±10 % and protein at least 80 % of the original at the same servings.
  function equivalents(base, sv, list, slot) {
    var b = nut(base, sv);
    return list.filter(function (r) { return r.id !== base.id && r.meal_slots.indexOf(slot) >= 0 && !A.conflicts(PC.diet, r.diet_tags).length; })
      .map(function (r) {
        var n = nut(r, sv), dk = (n.k - b.k) / (b.k || 1), score = Math.abs(dk) + 0.6 * Math.abs(n.p - b.p) / Math.max(b.p, 8) + 0.2 * Math.abs(n.c - b.c) / Math.max(b.c, 10) + 0.2 * Math.abs(n.f - b.f) / Math.max(b.f, 5);
        return { r: r, n: n, dk: dk, dp: n.p - b.p, score: score, ok: Math.abs(dk) <= 0.1 && n.p >= b.p * 0.8 };
      }).sort(function (a, c) { return (c.ok - a.ok) || a.score - c.score; });
  }
  function delta(v, unit, good) { var s = (v > 0 ? '+' : '') + Math.round(v) + unit; return '<span class="xs" style="font-weight:700;color:' + (good ? 'var(--pri-d)' : 'var(--gold-d)') + '">' + s + '</span>'; }

  var REP = [['one', 'This day'], ['all', 'Every day'], ['wk', 'Mon–Fri'], ['we', 'Sat–Sun']];
  async function pickRecipe(pid, day, slot, done) {
    var list = await approvedRecipes(); if (!list) return;
    var target = slotTarget(slot), cuisines = list.map(function (r) { return r.cuisine; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).sort();
    U.open(U.dhead(A.SLOT[slot] + ' · ' + A.DAYS[day]) +
      (target ? '<div class="row"><span class="pill pri">' + I('target', 's') + 'Target ' + U.n0(target) + ' kcal</span><span class="xs dim">' + Math.round((SHARE[slot] || 0.1) * 100) + '% of ' + U.n0(PC.t.kcal) + '</span></div>' : '') +
      '<label class="search" style="max-width:none">' + I('search', 's') + '<input id="prQ" placeholder="Search recipes"></label>' +
      '<div class="grid g2"><label class="f">Cuisine<select id="prC"><option value="">All cuisines</option>' + U.opt(cuisines) + '</select></label><label class="f">Repeat<select id="prRep">' + U.opt(REP) + '</select></label></div>' +
      '<div class="row"><label class="row nw sm"><input type="checkbox" id="prSlot" checked> ' + esc(A.SLOT[slot]) + ' recipes only</label><label class="row nw sm"><input type="checkbox" id="prAuto"' + (target ? ' checked' : ' disabled') + '> Portion to target</label><label class="row nw sm"><input type="checkbox" id="prSw" checked> Add 3 equivalent swaps</label></div>' +
      '<div class="res" id="prL" style="max-height:none"></div>', {}, function () {
      function draw() {
        var qv = (val('prQ') || '').toLowerCase(), cu = val('prC'), only = $('prSlot').checked, auto = $('prAuto').checked && target;
        var ok = list.filter(function (r) { return !A.conflicts(PC.diet, r.diet_tags).length && (!qv || r.name.toLowerCase().indexOf(qv) >= 0) && (!cu || r.cuisine === cu) && (!only || r.meal_slots.indexOf(slot) >= 0); });
        ok.forEach(function (r) { r._sv = auto ? portion(r, target) : 1; r._fit = target ? Math.abs((r.per_serving || {}).kcal * r._sv - target) / target : 0; });
        ok.sort(function (a, b) { return (b.meal_slots.indexOf(slot) >= 0) - (a.meal_slots.indexOf(slot) >= 0) || a._fit - b._fit || a.name.localeCompare(b.name); });
        $('prL').innerHTML = ok.slice(0, 120).map(function (r) {
          var n = nut(r, r._sv), fit = target ? r._fit <= 0.1 : false;
          return '<button data-r="' + r.id + '">' + scoreBadge(r.nutrition_score) + '<span class="sp"><b>' + esc(r.name) + '</b><div class="xs dim">' + esc(r.cuisine || '') + ' · ' + (r._sv !== 1 ? r._sv + '× · ' : '') + U.n0(n.k) + ' kcal · ' + U.n1(n.p) + ' g protein</div></span>' + (fit ? '<span class="pill pri">Fits</span>' : '') + '</button>';
        }).join('') || '<div class="empty sm">No matching recipes</div>';
        on('[data-r]', 'click', async function (b) {
          var r = ok.find(function (x) { return x.id === b.dataset.r; }), rep = val('prRep'), days = rep === 'all' ? [0, 1, 2, 3, 4, 5, 6] : rep === 'wk' ? [0, 1, 2, 3, 4] : rep === 'we' ? [5, 6] : [day];
          var alts = $('prSw').checked ? equivalents(r, r._sv, list, slot).filter(function (e) { return e.ok; }).slice(0, 3).map(function (e) { return e.r.id; }) : [];
          if (await q(sb.from('plan_meals').insert(days.map(function (d) { return { plan_id: pid, day_index: d, slot: slot, recipe_id: r.id, servings: r._sv, alternative_recipe_ids: alts }; })))) { U.close(); done(); }
        }, $('prL'));
      }
      $('prQ').addEventListener('input', draw); ['prC', 'prSlot', 'prAuto'].forEach(function (id) { $(id).addEventListener('change', draw); }); draw();
    });
  }
  function scoreBadge(s) { var v = s == null ? null : Math.round(s); var tone = v == null ? '' : v >= 70 ? 'tone-pri' : v >= 45 ? 'tone-gold' : 'tone-red'; return '<span class="score ' + tone + '" style="width:38px;height:38px;font-size:13px' + (v == null ? ';background:#EEF0F2' : '') + '">' + (v == null ? '—' : v) + '</span>'; }
  A.scoreBadge = scoreBadge;
  async function mealEdit(m, draft, done) {
    var list = await approvedRecipes(), base = list.find(function (r) { return r.id === m.recipe_id; }) || Object.assign({ meal_slots: [m.slot] }, m.recipes);
    var ps = m.recipes.per_serving || {}, eq = equivalents(base, +m.servings, list, m.slot), chosen = m.alternative_recipe_ids.slice();
    var shown = eq.filter(function (e) { return e.ok || chosen.indexOf(e.r.id) >= 0; }).concat(eq.filter(function (e) { return !e.ok && chosen.indexOf(e.r.id) < 0; }).slice(0, 6));
    U.open(U.dhead(m.recipes.name) + '<div class="sm dim">' + A.DAYS[m.day_index] + ' · ' + esc(A.SLOT[m.slot]) + (slotTarget(m.slot) ? ' · target ' + U.n0(slotTarget(m.slot)) + ' kcal' : '') + '</div>' +
      '<div class="mstats"><div><b>' + U.n0(ps.kcal * m.servings) + '</b><span>kcal</span></div><div><b>' + U.n1(ps.protein_g * m.servings) + '</b><span>protein</span></div><div><b>' + U.n1(ps.carb_g * m.servings) + '</b><span>carbs</span></div><div><b>' + U.n1(ps.fat_g * m.servings) + '</b><span>fat</span></div></div>' +
      '<div class="grid g2"><label class="f">Servings<input id="meS" type="number" step="0.5" min="0.5" max="5" value="' + m.servings + '"' + (draft ? '' : ' disabled') + '></label><label class="f">Note<input id="meN" value="' + esc(m.note) + '"' + (draft ? '' : ' disabled') + '></label></div>' +
      '<div class="row"><h3 style="margin:0">Client can swap to</h3><span class="sp"></span>' + (draft ? '<button class="btn sm" id="meTop">Pick top 3</button>' : '') + '</div>' +
      '<div class="res" style="max-height:340px">' + (shown.length ? shown.map(function (e) {
        var on1 = chosen.indexOf(e.r.id) >= 0; if (!draft && !on1) return '';
        return '<label class="row nw" style="padding:9px 12px;border-bottom:1px solid var(--line)"><input type="checkbox" data-alt="' + e.r.id + '"' + (on1 ? ' checked' : '') + (draft ? '' : ' disabled') + '><span class="sp">' + esc(e.r.name) + '<div class="xs dim">' + esc(e.r.cuisine || '') + ' · ' + U.n0(e.n.k) + ' kcal · ' + U.n1(e.n.p) + ' g P</div></span>' +
          delta(e.dk * 100, '%', Math.abs(e.dk) <= 0.1) + ' ' + delta(e.dp, ' g P', e.dp >= -2) + (e.ok ? ' <span class="pill pri">Equivalent</span>' : '') + '</label>';
      }).join('') : '<div class="empty sm">No other recipes for this meal</div>') + '</div>' +
      (draft ? '<div class="row"><button class="btn danger" id="meDel">' + I('trash', 's') + 'Remove</button><span class="sp"></span><button class="btn pri" id="meGo">Save</button></div>' : '') +
      '<a class="btn ghost sm" href="#/recipes/' + m.recipe_id + '">Open recipe' + I('chevr', 's') + '</a>', {}, function () {
      if (!draft) return;
      $('meTop').onclick = function () { var top = eq.filter(function (e) { return e.ok; }).slice(0, 3).map(function (e) { return e.r.id; }); [].forEach.call(document.querySelectorAll('[data-alt]'), function (c) { c.checked = top.indexOf(c.dataset.alt) >= 0; }); if (!top.length) U.toast('No equivalent recipes within 10% energy', true); };
      $('meGo').onclick = async function () {
        var alt = [].map.call(document.querySelectorAll('[data-alt]:checked'), function (x) { return x.dataset.alt; });
        if (await q(sb.from('plan_meals').update({ servings: num('meS') || 1, note: val('meN'), alternative_recipe_ids: alt }).eq('id', m.id))) { U.close(); done(); }
      };
      $('meDel').onclick = async function () { if (await q(sb.from('plan_meals').delete().eq('id', m.id))) { U.close(); done(); } };
    });
  }
  /* auto-fill: equivalent swaps for every meal, and empty slots for the week */
  async function autoSwaps(meals, done) {
    var list = await approvedRecipes(true), n = 0;
    for (var i = 0; i < meals.length; i++) {
      var m = meals[i], base = list.find(function (r) { return r.id === m.recipe_id; }); if (!base) continue;
      var alts = equivalents(base, +m.servings, list, m.slot).filter(function (e) { return e.ok; }).slice(0, 3).map(function (e) { return e.r.id; });
      if (alts.length && await q(sb.from('plan_meals').update({ alternative_recipe_ids: alts }).eq('id', m.id))) n++;
    }
    U.toast(n + ' meals now have equivalent swaps'); done();
  }
  async function fillWeek(pid, meals, done) {
    var list = await approvedRecipes(true), cuisines = list.map(function (r) { return r.cuisine; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).sort();
    var base = ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner'];
    U.open(U.dhead('Fill empty meals') + (PC.t ? '<div class="sm dim">Portions sized to ' + U.n0(PC.t.kcal) + ' kcal a day · food preference respected</div>' : '') +
      '<label class="f">Meals<div class="chips">' + base.map(function (s) { return '<label class="pill" style="padding:7px 11px;cursor:pointer"><input type="checkbox" data-fs="' + s + '" checked> ' + A.SLOT[s] + '</label>'; }).join('') + '</div></label>' +
      '<label class="f">Cuisines<div class="chips" style="max-height:160px;overflow:auto">' + cuisines.map(function (c) { return '<label class="pill" style="padding:7px 11px;cursor:pointer"><input type="checkbox" data-fc="' + esc(c) + '"> ' + esc(c) + '</label>'; }).join('') + '</div><span class="xs dim">None selected = all cuisines</span></label>' +
      '<label class="row nw sm"><input type="checkbox" id="fwSw" checked> Add 3 equivalent swaps to each</label>' +
      '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="fwGo">Fill week</button></div>', {}, function () {
      $('fwGo').onclick = async function () {
        var slots = [].map.call(document.querySelectorAll('[data-fs]:checked'), function (x) { return x.dataset.fs; });
        var cs = [].map.call(document.querySelectorAll('[data-fc]:checked'), function (x) { return x.dataset.fc; });
        var used = {}, rows = [];
        meals.forEach(function (m) { used[m.recipe_id] = (used[m.recipe_id] || 0) + 1; });
        slots.forEach(function (slot) {
          var target = slotTarget(slot), pool = list.filter(function (r) { return r.meal_slots.indexOf(slot) >= 0 && !A.conflicts(PC.diet, r.diet_tags).length && (!cs.length || cs.indexOf(r.cuisine) >= 0) && (r.per_serving || {}).kcal; });
          if (!pool.length) return;
          for (var d = 0; d < 7; d++) {
            if (meals.some(function (m) { return m.day_index === d && m.slot === slot; })) continue;
            var ranked = pool.map(function (r) { var sv = portion(r, target); return { r: r, sv: sv, s: (target ? Math.abs(r.per_serving.kcal * sv - target) / target : 0) + (used[r.id] || 0) * 0.35 + Math.random() * 0.08 }; }).sort(function (a, b) { return a.s - b.s; });
            var pick = ranked[0]; used[pick.r.id] = (used[pick.r.id] || 0) + 1;
            var alts = $('fwSw').checked ? equivalents(pick.r, pick.sv, list, slot).filter(function (e) { return e.ok; }).slice(0, 3).map(function (e) { return e.r.id; }) : [];
            rows.push({ plan_id: pid, day_index: d, slot: slot, recipe_id: pick.r.id, servings: pick.sv, alternative_recipe_ids: alts });
          }
        });
        if (!rows.length) return U.toast('Nothing to fill', true);
        if (await q(sb.from('plan_meals').insert(rows))) { U.close(); U.toast(rows.length + ' meals added. Review before marking ready.'); done(); }
      };
    });
  }

  /* ---------- meal log ---------- */
  async function mealDrawer(done) {
    var recs = await q(sb.from('recipes').select('id, name, per_serving').eq('status', 'approved').order('name')) || [];
    var now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    var hr = new Date().getHours(), slot = hr < 10 ? 'breakfast' : hr < 12 ? 'mid_morning' : hr < 15 ? 'lunch' : hr < 19 ? 'evening_snack' : 'dinner';
    U.open(U.dhead('Log meal') + '<div class="grid g2"><label class="f">When<input id="mlT" type="datetime-local" value="' + now + '" max="' + now + '"></label><label class="f">Meal<select id="mlS">' + U.opt(A.SLOTS, slot) + '</select></label></div>' +
      '<div class="seg" id="mlA">' + [['as_planned', 'As planned'], ['swapped', 'Swapped'], ['extra', 'Extra'], ['unplanned', 'Unplanned'], ['skipped', 'Skipped']].map(function (x, i) { return '<button type="button" data-a="' + x[0] + '" class="' + (i ? '' : 'on') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div id="mlBody"><label class="f">Recipe<select id="mlR"><option value="">Not a recipe</option>' + U.opt(recs.map(function (r) { return [r.id, r.name + ' · ' + U.n0((r.per_serving || {}).kcal) + ' kcal']; })) + '</select></label>' +
      '<div class="grid g2"><label class="f">Servings<input id="mlN" type="number" step="0.5" min="0.5" value="1"></label><span></span><label class="f">Description<input id="mlD"></label><label class="f">kcal (client estimate)<input id="mlK" type="number" min="0" max="5000"></label></div></div>' +
      '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="mlGo">Save</button></div>', {}, function () {
      var ad = 'as_planned';
      on('[data-a]', 'click', function (b) { ad = b.dataset.a; [].forEach.call($('mlA').children, function (x) { x.classList.toggle('on', x === b); }); $('mlBody').classList.toggle('hidden', ad === 'skipped'); }, $('layer'));
      $('mlGo').onclick = async function () {
        var row = { client_id: ctx.id, eaten_at: new Date(val('mlT')).toISOString(), slot: val('mlS'), adherence: ad, recipe_id: ad === 'skipped' ? null : val('mlR'), servings: num('mlN'), description: ad === 'skipped' ? null : val('mlD'), kcal_est: ad === 'skipped' ? null : num('mlK') };
        if (ad !== 'skipped' && !row.recipe_id && !row.description) { U.toast('Choose a recipe or describe the meal', true); return; }
        if (await q(sb.from('meal_logs').insert(row))) { U.close(); U.toast('Meal logged'); done(); }
      };
    });
  }

  /* ---------- Activity ---------- */
  async function tActivity() {
    var r = await Promise.all([q(sb.rpc('client_daily', { cid: ctx.id, days: 14 })), q(sb.from('movement_logs').select('*, activities(display_name, met)').eq('client_id', ctx.id).order('performed_on', { ascending: false }).order('created_at', { ascending: false }).limit(60)), curTarget()]);
    var daily = r[0] || [], logs = r[1] || [], t = r[2], last7 = daily.slice(-7);
    var mins = last7.reduce(function (s, x) { return s + (x.move_min || 0); }, 0), burn = last7.reduce(function (s, x) { return s + (+x.burn || 0); }, 0);
    var st = last7.filter(function (x) { return x.steps; }), avgSt = st.length ? st.reduce(function (s, x) { return s + x.steps; }, 0) / st.length : null;
    $('tab').innerHTML = '<div class="grid g3">' + A.kpi('clock', 'blue', mins, 'Active minutes, 7 days' + (t && t.active_minutes_per_week ? ' / ' + t.active_minutes_per_week : '')) +
      A.kpi('flame', 'gold', U.n0(burn), 'kcal burned, 7 days') + A.kpi('activity', 'pri', avgSt == null ? '—' : U.n0(avgSt), 'Average steps' + (t && t.steps_per_day ? ' / ' + U.n0(t.steps_per_day) : '')) + '</div>' +
      '<div style="margin-top:14px">' + card('Active minutes, last 14 days', '<div id="chM"></div>') + '</div>' +
      card('Activity log', logs.length ? '<div class="tw"><table><thead><tr><th>Date</th><th>Activity</th><th class="r">Minutes</th><th class="r">Steps</th><th class="r">kcal</th><th>By</th></tr></thead><tbody>' +
        logs.map(function (l) {
          return '<tr><td class="sm">' + U.dt(l.performed_on) + '</td><td><b>' + esc(l.activities ? l.activities.display_name : (l.custom_activity || 'Steps')) + '</b>' + (l.met_used ? '<div class="xs dim">' + l.met_used + ' MET</div>' : '') + '</td><td class="r">' + (l.minutes || '—') + '</td><td class="r">' + (l.steps ? U.n0(l.steps) : '—') + '</td>' +
            '<td class="r">' + (l.kcal_user != null ? '<b>' + U.n0(l.kcal_user) + '</b> <span class="xs dim">client</span>' : l.kcal_gross_est != null ? U.n0(l.kcal_gross_est) : '—') + '</td><td class="sm dim">' + by(l) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty sm">No activity logged</div>', '<span class="xs dim">' + A.src('COMPENDIUM_2024') + '</span><button class="btn sm" id="aLog">' + I('plus', 's') + 'Log activity</button>');
    U.bars($('chM'), daily.map(function (x) { return { l: U.dshort(x.day), v: x.move_min || 0, c: '#3F51B5' }; }), { unit: ' min', h: 200 });
    $('aLog').onclick = moveDrawer;
  }
  function moveDrawer() {
    var cats = [['walk', 'Walking'], ['run', 'Running'], ['cycle', 'Cycling'], ['yoga', 'Yoga'], ['strength', 'Strength'], ['dance', 'Dance'], ['sport', 'Sports'], ['home', 'Home'], ['work', 'Work'], ['custom', 'Other'], ['steps', 'Steps only']];
    U.open(U.dhead('Log activity') + '<label class="f">Date<input id="mvD" type="date" value="' + U.istToday() + '" max="' + U.istToday() + '"></label>' +
      '<div class="row" id="mvC">' + cats.map(function (c, i) { return '<button type="button" class="pill' + (i ? '' : ' pri') + '" style="padding:7px 12px" data-c="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '<label class="f" id="mvAw">Activity<select id="mvA"></select></label><label class="f hidden" id="mvCw">Describe<input id="mvCustom"></label>' +
      '<div class="grid g3"><label class="f" id="mvMw">Minutes<input id="mvM" type="number" min="1" max="600"></label><label class="f">Steps<input id="mvS" type="number" min="0" max="100000"></label><label class="f">Client kcal<input id="mvK" type="number" min="0" max="5000"></label></div>' +
      '<div class="kpi" style="padding:12px"><span class="ic tone-gold">' + I('flame') + '</span><div><div class="v" id="mvEst">—</div><div class="k" id="mvEstK">Estimated kcal</div></div></div>' +
      '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="mvGo">Save</button></div>', {}, function () {
      var c = 'walk', w = latestW() ? +latestW() : null;
      function fill() {
        $('mvAw').classList.toggle('hidden', c === 'custom' || c === 'steps'); $('mvCw').classList.toggle('hidden', c !== 'custom'); $('mvMw').classList.toggle('hidden', c === 'steps');
        $('mvA').innerHTML = S.activities.filter(function (a) { return a.category === c; }).map(function (a) { return '<option value="' + esc(a.code) + '">' + esc(a.display_name) + '</option>'; }).join(''); est();
      }
      function est() {
        var a = S.activities.find(function (x) { return x.code === val('mvA'); });
        var k = a && c !== 'custom' && c !== 'steps' ? E.movementKcal(a.met, w, num('mvM')) : null;
        $('mvEst').textContent = k ? k.gross : '—'; $('mvEstK').textContent = a && k ? 'Estimated kcal · ' + a.met + ' MET × ' + U.n1(w) + ' kg' : 'Estimated kcal';
      }
      on('[data-c]', 'click', function (b) { c = b.dataset.c; [].forEach.call($('mvC').children, function (x) { x.classList.toggle('pri', x === b); }); fill(); }, $('layer'));
      $('mvA').onchange = est; $('mvM').oninput = est; fill();
      $('mvGo').onclick = async function () {
        var row = { client_id: ctx.id, performed_on: val('mvD'), activity_code: c === 'custom' || c === 'steps' ? null : val('mvA'), custom_activity: c === 'custom' ? val('mvCustom') : null, minutes: c === 'steps' ? null : num('mvM'), steps: num('mvS'), kcal_user: num('mvK') };
        if (c !== 'steps' && !row.minutes) { $('mvM').reportValidity(); U.toast('Enter minutes', true); return; }
        if (c === 'steps' && !row.steps) { U.toast('Enter steps', true); return; }
        if (await q(sb.from('movement_logs').insert(row))) { U.close(); U.toast('Activity logged'); reload('activity'); }
      };
    });
  }

  /* ---------- Check-ins ---------- */
  async function tCheckins() {
    var r = await Promise.all([q(sb.rpc('client_daily', { cid: ctx.id, days: 14 })), q(sb.from('daily_checkins').select('*').eq('client_id', ctx.id).order('day', { ascending: false }).limit(60)), curTarget()]);
    var daily = r[0] || [], list = r[1] || [], t = r[2] || {};
    function tone(k, v) {
      if (v == null) return 'background:#F1F3F5;color:var(--ink3)';
      var g = k === 'water' ? v >= (t.water_l || 2.5) * 0.9 : k === 'sleep' ? v >= 7 : k === 'hunger' ? v <= 3 : v >= 4;
      var b = k === 'water' ? v < (t.water_l || 2.5) * 0.6 : k === 'sleep' ? v < 6 : k === 'hunger' ? v >= 5 : v <= 2;
      return g ? 'background:var(--pri-50);color:var(--pri-d)' : b ? 'background:var(--red-50);color:var(--red)' : 'background:var(--gold-50);color:var(--gold-d)';
    }
    var rows = [['water', 'Water L'], ['sleep', 'Sleep h'], ['energy', 'Energy'], ['mood', 'Mood'], ['hunger', 'Hunger']];
    $('tab').innerHTML = card('Last 14 days', '<div class="tw"><div class="heat" style="min-width:640px"><div></div>' + daily.map(function (x) { return '<div class="xs dim" style="text-align:center">' + U.dshort(x.day).split(' ')[0] + '</div>'; }).join('') +
        rows.map(function (rw) { return '<div class="sm mut">' + rw[1] + '</div>' + daily.map(function (x) { var v = x[rw[0]]; return '<div class="c" style="' + tone(rw[0], v == null ? null : +v) + '" title="' + U.dt(x.day) + '">' + (v == null ? '·' : U.n1(v)) + '</div>'; }).join(''); }).join('') + '</div></div>',
        '<button class="btn sm pri" id="ckAdd">' + I('plus', 's') + 'Add check-in</button>') +
      card('History', list.length ? '<div class="tw"><table><thead><tr><th>Day</th><th class="r">Water</th><th class="r">Sleep</th><th class="r">Energy</th><th class="r">Mood</th><th class="r">Hunger</th><th>Note</th></tr></thead><tbody>' +
        list.map(function (c) { return '<tr><td class="sm">' + U.dt(c.day) + '</td><td class="r">' + U.n1(c.water_l) + '</td><td class="r">' + U.n1(c.sleep_h) + '</td><td class="r">' + (c.energy || '—') + '</td><td class="r">' + (c.mood || '—') + '</td><td class="r">' + (c.hunger || '—') + '</td><td class="sm">' + esc(c.note) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty sm">No check-ins yet</div>');
    $('ckAdd').onclick = checkinDrawer;
  }
  function scale(id) { return '<div class="seg" id="' + id + '">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-v="' + n + '">' + n + '</button>'; }).join('') + '</div>'; }
  function checkinDrawer() {
    U.open(U.dhead('Check-in') + '<label class="f">Day<input id="ckD" type="date" value="' + U.istToday() + '" max="' + U.istToday() + '"></label>' +
      '<div class="grid g2"><label class="f">Water (L)<input id="ckW" type="number" step="0.25" min="0" max="10"></label><label class="f">Sleep (h)<input id="ckS" type="number" step="0.5" min="0" max="24"></label></div>' +
      '<label class="f">Energy' + scale('ckE') + '</label><label class="f">Mood' + scale('ckM') + '</label><label class="f">Hunger' + scale('ckH') + '</label>' +
      '<label class="f">Note<textarea id="ckN" rows="3"></textarea></label><div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="ckGo">Save</button></div>', {}, function () {
      var v = {};
      ['ckE', 'ckM', 'ckH'].forEach(function (id) { on('#' + id + ' [data-v]', 'click', function (b) { v[id] = +b.dataset.v; [].forEach.call($(id).children, function (x) { x.classList.toggle('on', x === b); }); }, $('layer')); });
      $('ckGo').onclick = async function () {
        var row = { client_id: ctx.id, day: val('ckD'), water_l: num('ckW'), sleep_h: num('ckS'), energy: v.ckE || null, mood: v.ckM || null, hunger: v.ckH || null, note: val('ckN') };
        if (await q(sb.from('daily_checkins').upsert(row, { onConflict: 'client_id,day' }))) { U.close(); U.toast('Check-in saved'); reload('checkins'); }
      };
    });
  }

  /* ---------- Progress ---------- */
  var SITES = [['chest_cm', 'Chest'], ['waist_cm', 'Waist'], ['hips_cm', 'Hips'], ['thighs_cm', 'Thighs'], ['arms_cm', 'Arms']];
  async function tProgress() {
    var m = await q(sb.from('measurements').select('*').eq('client_id', ctx.id).order('measured_on')) || [];
    var inch = function (cm) { return cm == null ? null : cm / 2.54; };
    var bmi = E.bmi(latestW(), (ctx.intake || {}).height_cm);
    var change = SITES.map(function (s) {
      var v = m.filter(function (x) { return x[s[0]] != null; }); if (!v.length) return null;
      var a = inch(v[0][s[0]]), b = inch(v[v.length - 1][s[0]]);
      return '<div class="kpi" style="padding:14px"><div><div class="k" style="margin:0 0 4px">' + s[1] + '</div><div class="v" style="font-size:20px">' + U.n1(b) + '<span class="sm dim"> in</span></div><div class="sm" style="color:' + (b - a < 0 ? 'var(--pri-d)' : b - a > 0 ? 'var(--gold-d)' : 'var(--ink3)') + ';font-weight:700">' + (v.length > 1 ? (b - a > 0 ? '+' : '') + U.n1(b - a) + ' in' : '—') + '</div></div></div>';
    }).filter(Boolean);
    $('tab').innerHTML = '<div class="grid g-main"><div>' + card('Weight', '<div id="chW2"></div>', '<button class="btn sm pri" id="msAdd">' + I('plus', 's') + 'Add measurement</button>') + '</div><div class="stack">' +
      '<div class="grid g2">' + A.kpi('scale', 'pri', U.n1(latestW()), 'kg now') + A.kpi('target', 'gold', ctx.en && ctx.en.goal_weight_kg ? U.n1(ctx.en.goal_weight_kg) : '—', 'Goal kg') + '</div>' +
      (bmi ? '<div class="kpi">' + U.ring(Math.min(100, bmi.value / 35 * 100), bmi.category === 'Normal' ? '#0E6B5C' : '#E29A2E', bmi.value) + '<div><div class="v" style="font-size:18px">' + esc(bmi.category) + '</div><div class="k">BMI ' + A.src('MISRA_2009') + '</div></div></div>' : '') +
      card('Body measurements', change.length ? '<div class="grid g2">' + change.join('') + '</div>' : '<div class="empty sm">None recorded</div>') + '</div></div>' +
      card('All entries', m.length ? '<div class="tw"><table><thead><tr><th>Date</th><th class="r">Weight kg</th>' + SITES.map(function (s) { return '<th class="r">' + s[1] + ' in</th>'; }).join('') + '<th>Note</th></tr></thead><tbody>' +
        m.slice().reverse().map(function (x) { return '<tr><td class="sm">' + U.dt(x.measured_on) + '</td><td class="r"><b>' + U.n1(x.weight_kg) + '</b></td>' + SITES.map(function (s) { return '<td class="r">' + U.n1(inch(x[s[0]])) + '</td>'; }).join('') + '<td class="sm">' + esc(x.note) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<div class="empty sm">No entries</div>');
    U.line($('chW2'), m.filter(function (x) { return x.weight_kg != null; }).map(function (x) { return { x: x.measured_on, y: x.weight_kg }; }), { goal: ctx.en && ctx.en.goal_weight_kg, unit: ' kg', h: 260, xEnd: ctx.en && ctx.en.event_date });
    $('msAdd').onclick = function () {
      U.open(U.dhead('Add measurement') + '<div class="grid g2"><label class="f">Date<input id="mfD" type="date" value="' + U.istToday() + '" max="' + U.istToday() + '"></label><label class="f">Weight (kg)<input id="mfW" type="number" step="0.1" min="30" max="250"></label></div>' +
        '<div class="grid g3">' + SITES.map(function (s) { return '<label class="f">' + s[1] + ' (in)<input id="mf' + s[1] + '" type="number" step="0.1" min="5" max="80"></label>'; }).join('') + '</div><label class="f">Note<input id="mfN"></label>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="mfGo">Save</button></div>', {}, function () {
        $('mfGo').onclick = async function () {
          var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
          var row = { client_id: ctx.id, measured_on: val('mfD'), weight_kg: num('mfW'), chest_cm: cm('mfChest'), waist_cm: cm('mfWaist'), hips_cm: cm('mfHips'), thighs_cm: cm('mfThighs'), arms_cm: cm('mfArms'), note: val('mfN') };
          if (row.weight_kg == null && !SITES.some(function (s) { return row[s[0]] != null; })) { U.toast('Enter at least one value', true); return; }
          if (await q(sb.from('measurements').insert(row))) { U.close(); U.toast('Saved'); reload('progress'); }
        };
      });
    };
  }

  /* ---------- Notes & pauses ---------- */
  var KIND = { routine_weekly: ['Weekly review', 'pri', 'check'], triage: ['Follow-up', 'red', 'alert'], check_in_call: ['Call', 'blue', 'phone'], note: ['Note', 'gold', 'note'] };
  var PR = [['wedding_function', 'Wedding function'], ['travel', 'Travel'], ['illness', 'Illness'], ['family', 'Family'], ['work', 'Work'], ['other', 'Other']];
  async function tNotes() {
    var r = await Promise.all([q(sb.from('reviews').select('*, profiles:coach_id(full_name)').eq('client_id', ctx.id).order('created_at', { ascending: false })), q(sb.from('pauses').select('*').eq('client_id', ctx.id).order('starts_on', { ascending: false }))]);
    var rv = r[0] || [], ps = r[1] || [], td = U.istToday(), PRL = {}; PR.forEach(function (x) { PRL[x[0]] = x[1]; });
    $('tab').innerHTML = '<div class="grid g-main">' + card('Notes', '<div class="stack" style="margin-bottom:14px"><div class="row"><select id="nK" style="width:auto">' + U.opt([['routine_weekly', 'Weekly review'], ['check_in_call', 'Call'], ['triage', 'Follow-up'], ['note', 'Note']]) + '</select></div><textarea id="nS" rows="3" placeholder="Write a note"></textarea><div class="row"><span class="sp"></span><button class="btn pri" id="nGo">Save note</button></div></div>' +
        (rv.length ? '<div class="feed">' + rv.map(function (x) { var k = KIND[x.kind]; return '<div class="it"><span class="ic tone-' + k[1] + '">' + I(k[2], 's') + '</span><div class="sp"><div class="row"><b>' + k[0] + '</b><span class="xs dim">' + U.dtime(x.created_at) + ' · ' + esc(x.profiles ? x.profiles.full_name : '') + '</span></div><div style="white-space:pre-wrap;margin-top:4px">' + esc(x.summary) + '</div></div></div>'; }).join('') + '</div>' : '<div class="empty sm">No notes yet</div>')) +
      '<div>' + card('Pauses', ps.length ? '<div class="feed">' + ps.map(function (x) { var live = x.starts_on <= td && x.ends_on >= td; return '<div class="it"><span class="ic tone-' + (live ? 'gold' : 'blue') + '">' + I('pause', 's') + '</span><div class="sp"><b>' + esc(PRL[x.reason]) + '</b>' + (live ? ' <span class="pill gold">Now</span>' : '') + '<div class="sm mut">' + U.dshort(x.starts_on) + ' – ' + U.dt(x.ends_on) + '</div>' + (x.note ? '<div class="sm">' + esc(x.note) + '</div>' : '') + '</div></div>'; }).join('') + '</div>' : '<div class="empty sm">No pauses</div>', '<button class="btn sm" id="psAdd">' + I('plus', 's') + 'Add</button>') + '</div></div>';
    $('nGo').onclick = async function () { if (!val('nS')) return; if (await q(sb.from('reviews').insert({ client_id: ctx.id, coach_id: S.me.id, kind: val('nK'), summary: val('nS') }))) { U.toast('Saved'); reload('notes'); } };
    $('psAdd').onclick = function () {
      U.open(U.dhead('Add pause') + '<div class="grid g2"><label class="f">From<input id="pfA" type="date" required value="' + td + '"></label><label class="f">To<input id="pfB" type="date" required></label></div><label class="f">Reason<select id="pfR">' + U.opt(PR) + '</select></label><label class="f">Note<input id="pfN"></label>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="pfGo">Save</button></div>', { center: true }, function () {
        $('pfGo').onclick = async function () { if (!val('pfA') || !val('pfB')) return $('pfB').reportValidity(); if (await q(sb.from('pauses').insert({ client_id: ctx.id, starts_on: val('pfA'), ends_on: val('pfB'), reason: val('pfR'), note: val('pfN') }))) { U.close(); U.toast('Pause added'); reload('notes'); } };
      });
    };
  }

  /* ---------- Profile ---------- */
  var YN = { true: 'Yes', false: 'No' };
  function cap(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  async function tProfile() {
    var r = await Promise.all([one(sb.from('safety_screens').select('*').eq('client_id', ctx.id).maybeSingle()), q(sb.from('consents').select('*, consent_notices(version)').eq('client_id', ctx.id).order('granted_at', { ascending: false })), one(sb.from('client_health_disclosures').select('*').eq('client_id', ctx.id).maybeSingle()), q(sb.rpc('client_app_access', { cid: ctx.id }))]);
    var s = r[0], cons = r[1] || [], hd = r[2], acc = (Array.isArray(r[3]) ? r[3] : [])[0] || {}, cl = ctx.cl, en = ctx.en || {}, i = ctx.intake || {};
    var hasHC = cons.some(function (c) { return c.purpose === 'health_disclosure' && !c.withdrawn_at; });
    function kv(rows) { return '<dl class="kv">' + rows.map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + (x[1] == null || x[1] === '' ? '<span class="dim">—</span>' : esc(x[1])) + '</dd>'; }).join('') + '</dl>'; }
    var safe = !s ? '<div class="alert">' + I('alert', 's') + 'Not completed</div>' : s.clearance === 'required' ? '<div class="alert">' + I('alert', 's') + 'Medical clearance needed</div>' : s.clearance === 'cleared' ? '<div class="alert pri">' + I('check', 's') + 'Cleared ' + U.dt(s.cleared_at) + '</div>' : '<div class="alert pri">' + I('check', 's') + 'No flags</div>';
    var PURP = { coaching_core: 'Coaching', health_disclosure: 'Health information', progress_photos: 'Progress photos', testimonial_use: 'Testimonials' };
    $('tab').innerHTML = '<div class="grid g2"><div class="stack">' +
      card('Contact', kv([['Phone', cl.phone], ['WhatsApp', cl.whatsapp], ['Email', cl.email], ['State', i.state]]), '<button class="btn sm" id="edC">' + I('edit', 's') + 'Edit</button>') +
      card('Programme', kv([['Programme', en.programs && en.programs.name], ['Status', A.EN_ST[en.status]], ['Start', en.start_date && U.dt(en.start_date)], ['Event', en.event_date && U.dt(en.event_date)], ['Final fitting', en.outfit_fitting_date && U.dt(en.outfit_fitting_date)], ['Goal weight', en.goal_weight_kg && U.n1(en.goal_weight_kg) + ' kg']]), '<button class="btn sm" id="edP">' + I('edit', 's') + 'Edit</button>') +
      card('Body & lifestyle', kv([['Age', i.age_years], ['Sex at birth', i.sex === 'male' ? 'Male' : i.sex === 'female' ? 'Female' : null], ['Height', i.height_cm && i.height_cm + ' cm'], ['Intake weight', i.weight_kg && i.weight_kg + ' kg'], ['Activity', i.activity_level && E.PAL_LABEL[i.activity_level]], ['Occupation', i.occupation], ['Stress', i.stress_level && i.stress_level.replace('_', ' ')], ['Motivation', i.motivation_score && i.motivation_score + ' / 10'], ['Water', i.water_l && i.water_l + ' L'], ['Sleep', i.sleep_h && i.sleep_h + ' h'], ['Alcohol', i.alcohol], ['Smoking', i.smoking], ['Goal', i.long_term_goal], ['Weight history', i.weight_history]]), '<button class="btn sm" id="edL">' + I('edit', 's') + 'Edit</button>') +
      card('Food & exercise', kv([['Preference', A.DIET_L[i.diet_pref]], ['Meals per day', i.meals_per_day], ['Favourites', i.favourite_foods], ['Dislikes', i.least_favourite_foods], ['Previous diets', i.previous_diets]].concat(Object.keys(i.current_routine || {}).map(function (k) { return [A.SLOT[k] || k, i.current_routine[k]]; })).concat([['Exercises now', YN[i.exercises_now]], ['Days per week', (i.exercise || {}).days_per_week], ['Where', (i.exercise || {}).place], ['When', (i.exercise || {}).time], ['Weight training', (i.exercise || {}).weight_training], ['Supplements', (i.supplements || {}).using]]))) +
      '</div><div class="stack">' +
      card('App access', acc.linked ? '<div class="row nw"><span class="score tone-pri" style="width:38px;height:38px">' + I('check', 's') + '</span><div><b>' + esc(acc.login_email) + '</b><div class="xs dim">' + (acc.must_change ? 'Temporary password not yet changed' : acc.last_sign_in ? 'Last active ' + U.ago(acc.last_sign_in) : 'Not signed in yet') + '</div></div></div>'
        : '<div class="row nw"><span class="score" style="width:38px;height:38px;background:var(--hover);color:var(--ink3)">' + I('lock', 's') + '</span><div><b>No login yet</b><div class="xs dim">' + (cl.email ? esc(cl.email) : 'Add an email in Contact') + '</div></div></div>',
        '<button class="btn sm' + (acc.linked ? '' : ' pri') + '" id="appGo"' + (cl.email || acc.linked ? '' : ' disabled') + '>' + I('send', 's') + (acc.linked ? 'Reset password' : 'Create login') + '</button>') +
      card('Safety screen', safe + (s ? '<div style="margin-top:12px">' + kv([['Adult confirmed', YN[s.confirmed_adult]], ['Pregnant / breastfeeding', cap(s.pregnant_or_breastfeeding.replace(/_/g, ' '))], ['Condition under treatment', YN[s.condition_under_treatment]], ['Prescribed medication', YN[s.takes_prescribed_medication]], ['Injury or pain', YN[s.current_injury_or_pain]], ['Eating disorder history', cap(s.eating_disorder_history.replace(/_/g, ' '))], ['Recent surgery / hospital', YN[s.recent_surgery_or_hospitalisation]]].concat(s.clearance_evidence ? [['Clearance document', s.clearance_evidence]] : [])) + '</div>' : ''),
        (s && s.clearance === 'required' ? '<button class="btn sm pri" id="clr">Record clearance</button>' : '') + '<button class="btn sm" id="ssEd">' + I('edit', 's') + (s ? 'Update' : 'Complete') + '</button>') +
      card('Consents', '<div class="feed">' + (cons.map(function (c) { return '<div class="it"><span class="ic tone-' + (c.withdrawn_at ? 'red' : 'pri') + '">' + I(c.withdrawn_at ? 'x' : 'check', 's') + '</span><div class="sp"><b>' + esc(PURP[c.purpose] || c.purpose) + '</b> <span class="xs dim">v' + esc(c.consent_notices ? c.consent_notices.version : '') + '</span><div class="sm mut">' + (c.withdrawn_at ? 'Withdrawn ' + U.dt(c.withdrawn_at) : 'Signed ' + U.dt(c.granted_at)) + ' · ' + esc(c.evidence_ref || 'In app') + '</div></div>' + (c.withdrawn_at ? '' : '<button class="btn sm ghost" data-wd="' + c.id + '" data-p="' + c.purpose + '">Withdraw</button>') + '</div>'; }).join('') || '<div class="empty sm">None</div>') + '</div>',
        hasHC ? '' : '<button class="btn sm" id="hcAdd">' + I('plus', 's') + 'Health consent</button>') +
      card('Health information', hasHC ? (hd ? kv([['Periods regular', hd.periods_regular], ['Cycle length', hd.cycle_length_days && hd.cycle_length_days + ' days'], ['Bleeding days', hd.bleeding_days], ['Flow', hd.flow], ['Painful periods', hd.painful_periods], ['Cycle symptoms', hd.cycle_symptoms], ['Diagnosed', (hd.diagnosed || []).join(', ')], ['Other', hd.diagnosed_other], ['Current condition', hd.current_condition], ['Medication', hd.medication], ['Doctor restrictions', hd.doctor_restrictions], ['Current injury', hd.current_injury], ['Injury history', hd.injury_history], ['Recovered', hd.injury_recovered], ['Food allergies', hd.food_allergies], ['Lactose intolerant', hd.lactose_intolerant], ['Gluten intolerant', hd.gluten_intolerant]]) : '<div class="empty sm">Not recorded</div>') : '<div class="empty sm">' + I('lock') + 'Needs health consent</div>',
        hasHC ? '<button class="btn sm" id="hdEd">' + I('edit', 's') + (hd ? 'Edit' : 'Record') + '</button>' : '') + '</div></div>';
    $('appGo').onclick = function () { appLogin(acc.linked); };
    $('edC').onclick = editContact; $('edP').onclick = editProgramme; $('edL').onclick = editLifestyle;
    $('ssEd').onclick = function () { safetyDrawer(s); };
    if ($('clr')) $('clr').onclick = clearanceDrawer;
    if ($('hcAdd')) $('hcAdd').onclick = healthConsentDrawer;
    if ($('hdEd')) $('hdEd').onclick = function () { healthDrawer(hd); };
    on('[data-wd]', 'click', function (b) { withdrawDrawer(b.dataset.wd, b.dataset.p); });
  }
  async function appLogin(reset) {
    if (!(await U.confirm(reset ? 'Reset app password?' : 'Create app login?', reset ? 'The current password stops working.' : esc(ctx.cl.email), reset ? 'Reset' : 'Create'))) return;
    var r = await sb.functions.invoke('client-login', { body: { client_id: ctx.id } });
    var d = r.data || {};
    if (r.error || d.error) {
      var msg = d.error; if (!msg && r.error && r.error.context && r.error.context.json) { try { msg = (await r.error.context.json()).error; } catch (e) { /* ignore */ } }
      U.toast(msg || (r.error && r.error.message) || 'Could not create login', true); return;
    }
    var appUrl = location.origin + location.pathname.replace(/[^/]*$/, '') + 'app/';
    var text = 'Hi ' + ctx.cl.full_name.split(' ')[0] + ', your ' + ((ctx.en && ctx.en.programs && ctx.en.programs.name) || 'programme') + ' app is ready.\n' + appUrl + '\nEmail: ' + d.email + '\nTemporary password: ' + d.temp_password + '\nYou will be asked to set your own password.';
    var link = A.wa(ctx.cl.whatsapp || ctx.cl.phone, text);
    U.open(U.dhead(reset ? 'Password reset' : 'Login created') + '<div class="mstats" style="grid-template-columns:1fr"><div style="padding:14px"><span>Temporary password</span><b style="font-size:22px;letter-spacing:.04em;user-select:all">' + esc(d.temp_password) + '</b></div></div>' +
      '<dl class="kv"><dt>App</dt><dd>' + esc(appUrl) + '</dd><dt>Email</dt><dd>' + esc(d.email) + '</dd></dl>' +
      '<div class="row"><span class="sp"></span><button class="btn" id="alCopy">' + I('copy', 's') + 'Copy</button>' + (link ? '<a class="btn pri" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">' + I('chat', 's') + 'Send on WhatsApp</a>' : '') + '</div>', { center: true }, function () {
      $('alCopy').onclick = function () { navigator.clipboard.writeText(text).then(function () { U.toast('Copied'); }); };
    });
    reload('profile');
  }
  function footer(id) { return '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="' + id + '">Save</button></div>'; }
  function editContact() {
    var c = ctx.cl;
    U.open(U.dhead('Contact') + '<label class="f">Full name<input id="ecN" required value="' + esc(c.full_name) + '"></label><div class="grid g2"><label class="f">Phone<input id="ecP" value="' + esc(c.phone) + '"></label><label class="f">WhatsApp<input id="ecW" value="' + esc(c.whatsapp) + '"></label></div><label class="f">Email<input id="ecE" type="email" value="' + esc(c.email) + '"></label>' + footer('ecGo'), {}, function () {
      $('ecGo').onclick = async function () { if (!val('ecN')) return $('ecN').reportValidity(); if (await q(sb.from('clients').update({ full_name: val('ecN'), phone: val('ecP'), whatsapp: val('ecW'), email: val('ecE') }).eq('id', ctx.id))) { U.close(); U.toast('Saved'); reload('profile'); } };
    });
  }
  function editProgramme() {
    var e = ctx.en; if (!e) return;
    U.open(U.dhead('Programme') + '<label class="f">Status<select id="epS">' + U.opt([['trial', 'Trial'], ['active', 'Active'], ['paused', 'Paused'], ['completed', 'Completed']], e.status) + '</select></label>' +
      '<div class="grid g2"><label class="f">Start<input id="epA" type="date" value="' + esc(e.start_date) + '"></label><label class="f">Event date<input id="epE" type="date" value="' + esc(e.event_date) + '"></label><label class="f">Final fitting<input id="epF" type="date" value="' + esc(e.outfit_fitting_date) + '"></label><label class="f">Goal weight (kg)<input id="epG" type="number" step="0.1" min="30" max="250" value="' + esc(e.goal_weight_kg) + '"></label></div>' + footer('epGo'), {}, function () {
      $('epGo').onclick = async function () { if (await q(sb.from('enrolments').update({ status: val('epS'), start_date: val('epA'), event_date: val('epE'), outfit_fitting_date: val('epF'), goal_weight_kg: num('epG'), updated_at: new Date().toISOString() }).eq('id', e.id))) { U.close(); U.toast('Saved'); reload('profile'); } };
    });
  }
  function editLifestyle() {
    var i = ctx.intake || {};
    U.open(U.dhead('Body & lifestyle') + '<div class="grid g2"><label class="f">Age<input id="elA" type="number" min="18" max="100" value="' + esc(i.age_years) + '"></label><label class="f">Sex at birth<select id="elX"><option value=""></option>' + U.opt([['female', 'Female'], ['male', 'Male']], i.sex) + '</select></label>' +
      '<label class="f">Height (cm)<input id="elH" type="number" step="0.1" min="120" max="230" value="' + esc(i.height_cm) + '"></label><label class="f">Activity level<select id="elL">' + U.opt([['sedentary', 'Sedentary'], ['moderate', 'Moderately active'], ['heavy', 'Highly active']], i.activity_level) + '</select></label>' +
      '<label class="f">Food preference<select id="elD">' + U.opt(A.DIET, i.diet_pref) + '</select></label><label class="f">Meals per day<input id="elM" type="number" min="1" max="10" value="' + esc(i.meals_per_day) + '"></label>' +
      '<label class="f">Water (L)<input id="elW" type="number" step="0.1" value="' + esc(i.water_l) + '"></label><label class="f">Sleep (h)<input id="elS" type="number" step="0.5" value="' + esc(i.sleep_h) + '"></label></div>' +
      '<label class="f">Favourite foods<textarea id="elF">' + esc(i.favourite_foods) + '</textarea></label><label class="f">Dislikes<textarea id="elN">' + esc(i.least_favourite_foods) + '</textarea></label>' + footer('elGo'), {}, function () {
      $('elGo').onclick = async function () {
        var row = { client_id: ctx.id, age_years: num('elA'), sex: val('elX'), height_cm: num('elH'), activity_level: val('elL'), diet_pref: val('elD'), meals_per_day: num('elM'), water_l: num('elW'), sleep_h: num('elS'), favourite_foods: val('elF'), least_favourite_foods: val('elN'), updated_at: new Date().toISOString() };
        if (await q(sb.from('client_intake').upsert(row, { onConflict: 'client_id' }))) { U.close(); U.toast('Saved'); reload('profile'); }
      };
    });
  }
  function safetyDrawer(s) {
    var yn = function (id, l, v) { return '<label class="f">' + l + '<select id="' + id + '" required><option value=""></option>' + U.opt([['false', 'No'], ['true', 'Yes']], v == null ? '' : String(v)) + '</select></label>'; };
    U.open(U.dhead('Safety screen') + yn('ssAdult', 'Aged 18 or over', s && s.confirmed_adult) +
      '<label class="f">Pregnant or breastfeeding<select id="ssPreg" required><option value=""></option>' + U.opt([['no', 'No'], ['yes', 'Yes'], ['possibly', 'Possibly'], ['prefer_not_to_say', 'Prefer not to say']], s && s.pregnant_or_breastfeeding) + '</select></label>' +
      yn('ssCond', 'Condition under a doctor\'s treatment', s && s.condition_under_treatment) + yn('ssMed', 'Prescribed medication', s && s.takes_prescribed_medication) + yn('ssInj', 'Current injury or pain', s && s.current_injury_or_pain) +
      '<label class="f">History of an eating disorder<select id="ssEd" required><option value=""></option>' + U.opt([['no', 'No'], ['yes', 'Yes'], ['prefer_not_to_say', 'Prefer not to say']], s && s.eating_disorder_history) + '</select></label>' +
      yn('ssSurg', 'Surgery or hospital stay in last 6 months', s && s.recent_surgery_or_hospitalisation) + footer('ssGo'), {}, function () {
      $('ssGo').onclick = async function () {
        var bad = [].find.call($('layer').querySelectorAll('select'), function (x) { return !x.checkValidity(); }); if (bad) return bad.reportValidity();
        var b = function (id) { return val(id) === 'true'; };
        var row = { client_id: ctx.id, confirmed_adult: b('ssAdult'), pregnant_or_breastfeeding: val('ssPreg'), condition_under_treatment: b('ssCond'), takes_prescribed_medication: b('ssMed'), current_injury_or_pain: b('ssInj'), eating_disorder_history: val('ssEd'), recent_surgery_or_hospitalisation: b('ssSurg') };
        if (await q(sb.from('safety_screens').upsert(row, { onConflict: 'client_id' }))) { U.close(); U.toast('Safety screen saved'); reload('profile'); }
      };
    });
  }
  function clearanceDrawer() {
    U.open(U.dhead('Medical clearance') + '<label class="f">Document reference<input id="clrEv" required minlength="10" placeholder="Doctor, registration no., date, file ID"></label>' + footer('clrGo'), { center: true }, function () {
      $('clrGo').onclick = async function () { if (!$('clrEv').checkValidity()) return $('clrEv').reportValidity(); if (await q(sb.from('safety_screens').update({ clearance: 'cleared', clearance_evidence: val('clrEv') }).eq('client_id', ctx.id))) { U.close(); U.toast('Clearance recorded'); reload('profile'); } };
    });
  }
  function healthConsentDrawer() {
    var n = S.notices.find(function (x) { return x.purpose === 'health_disclosure'; });
    if (!n) { U.toast('No health consent notice is published', true); return; }
    U.open(U.dhead('Health information consent') + '<div style="max-height:240px;overflow:auto;background:var(--hover);border-radius:10px;padding:14px;white-space:pre-wrap;font-size:13px">' + esc(n.body) + '</div>' +
      '<label class="f">Signed form reference<input id="hcEv" required minlength="4"></label>' + footer('hcGo'), {}, function () {
      $('hcGo').onclick = async function () { if (!$('hcEv').checkValidity()) return $('hcEv').reportValidity(); if (await q(sb.from('consents').insert({ client_id: ctx.id, notice_id: n.id, purpose: 'health_disclosure', method: 'signed_form_recorded_by_staff', evidence_ref: val('hcEv') }))) { U.close(); U.toast('Consent recorded'); reload('profile'); } };
    });
  }
  function withdrawDrawer(id, purpose) {
    var core = purpose === 'coaching_core';
    U.confirm('Record withdrawal?', core ? 'Enrolment ends, live plans are archived and an erasure request opens.' : 'Health information is deleted now.', 'Record withdrawal', true).then(async function (ok) {
      if (ok && await q(sb.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', id))) { U.toast('Withdrawal recorded'); reload('profile'); }
    });
  }
  function healthDrawer(h) {
    h = h || {}; var t = function (k, l, ta) { return '<label class="f">' + l + (ta ? '<textarea id="hd_' + k + '" rows="2">' + esc(h[k]) + '</textarea>' : '<input id="hd_' + k + '" value="' + esc(h[k]) + '">') + '</label>'; };
    var dx = ['PCOS', 'Endometriosis', 'Thyroid condition', 'Anaemia', 'Other'];
    U.open(U.dhead('Health information') + '<div class="grid g2"><label class="f">Periods regular<select id="hd_periods_regular"><option value=""></option>' + U.opt(['Yes', 'No', 'Not sure', 'I do not currently get periods'], h.periods_regular) + '</select></label>' +
      '<label class="f">Flow<select id="hd_flow"><option value=""></option>' + U.opt(['Light', 'Moderate', 'Heavy', 'It changes', 'Not sure'], h.flow) + '</select></label>' +
      '<label class="f">Cycle length (days)<input id="hd_cycle_length_days" type="number" min="10" max="120" value="' + esc(h.cycle_length_days) + '"></label><label class="f">Bleeding days<input id="hd_bleeding_days" type="number" min="0" max="20" value="' + esc(h.bleeding_days) + '"></label></div>' +
      '<label class="f">Painful periods<select id="hd_painful_periods"><option value=""></option>' + U.opt(['No', 'Sometimes', 'Often', 'Prefer to discuss'], h.painful_periods) + '</select></label>' + t('cycle_symptoms', 'Cycle symptoms', true) +
      '<label class="f">Diagnosed with<div class="row">' + dx.map(function (d) { return '<label class="pill" style="padding:7px 11px;cursor:pointer"><input type="checkbox" data-dx value="' + d + '"' + ((h.diagnosed || []).indexOf(d) >= 0 ? ' checked' : '') + '> ' + d + '</label>'; }).join('') + '</div></label>' +
      t('diagnosed_other', 'Other') + t('current_condition', 'Current condition') + t('medication', 'Medication') + t('doctor_restrictions', 'Doctor\'s restrictions') + t('current_injury', 'Current injury') + t('injury_history', 'Injury history') + t('injury_recovered', 'Recovered') + t('food_allergies', 'Food allergies') +
      '<div class="grid g2">' + t('lactose_intolerant', 'Lactose intolerant') + t('gluten_intolerant', 'Gluten intolerant') + '</div>' + footer('hdGo'), {}, function () {
      $('hdGo').onclick = async function () {
        var row = { client_id: ctx.id, diagnosed: [].map.call(document.querySelectorAll('[data-dx]:checked'), function (x) { return x.value; }), updated_at: new Date().toISOString() };
        ['periods_regular', 'cycle_length_days', 'bleeding_days', 'flow', 'cycle_symptoms', 'painful_periods', 'diagnosed_other', 'current_condition', 'medication', 'doctor_restrictions', 'current_injury', 'injury_history', 'injury_recovered', 'food_allergies', 'lactose_intolerant', 'gluten_intolerant'].forEach(function (k) { row[k] = val('hd_' + k); });
        ['cycle_length_days', 'bleeding_days'].forEach(function (k) { row[k] = row[k] == null ? null : Number(row[k]); });
        if (await q(sb.from('client_health_disclosures').upsert(row, { onConflict: 'client_id' }))) { U.close(); U.toast('Saved'); reload('profile'); }
      };
    });
  }
})();
