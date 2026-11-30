/* Client app. Every rule is enforced again in the database (row-level security and triggers). */
(function () {
  'use strict';
  var C = window.THC_CONFIG, E = window.Engine, U = window.UI, $ = U.$, esc = U.esc, I = U.icon, val = U.val, num = U.num;
  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'thc-client-auth' } });
  var S = { user: null, me: null, target: null, activities: [] };

  var SLOTS = [['on_waking', 'On waking'], ['breakfast', 'Breakfast'], ['mid_morning', 'Mid-morning'], ['lunch', 'Lunch'], ['evening_snack', 'Evening snack'], ['dinner', 'Dinner'], ['before_bed', 'Before bed'], ['pre_workout', 'Pre-workout'], ['post_workout', 'Post-workout']];
  var SLOT = {}, ORDER = {}; SLOTS.forEach(function (s, i) { SLOT[s[0]] = s[1]; ORDER[s[0]] = i; });
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  function fail(e) { var m = (e && (e.message || e.error_description)) || 'Something went wrong'; U.toast(m, true); return null; }
  async function q(p) { var r = await p; if (r.error) { fail(r.error); return null; } return r.data == null ? true : r.data; }
  function on(sel, ev, fn, scope) { [].forEach.call((scope || document).querySelectorAll(sel), function (el) { el.addEventListener(ev, function (e) { fn(el, e); }); }); }
  function card(title, body, act) { return '<div class="card">' + (title ? '<div class="card-h"><h2>' + title + '</h2><span class="sp"></span>' + (act || '') + '</div>' : '') + body + '</div>'; }
  function foot(id, label) { return '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="' + id + '">' + (label || 'Save') + '</button></div>'; }
  function src(id, cite) { return '<span class="tip" title="' + esc(cite) + '">' + I('info', 's') + '</span>'; }
  function today() { return U.istToday(); }
  function nowLocal() { return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
  function cid() { return S.me.client_id; }
  function evName() { return String(S.me.event_label || 'event').replace(/\s*date$/i, '').toLowerCase() || 'event'; }
  function L(v) { return v == null ? '—' : (Math.round(v * 100) / 100).toString(); }

  /* ---------- gate (sign-in, password, consent) ---------- */
  $('gMark').innerHTML = I('leaf', 'l');
  function gate(title, sub, body, bind) {
    $('app').classList.add('hidden'); $('gate').classList.remove('hidden');
    $('gTitle').textContent = title; $('gSub').textContent = sub || ''; $('gBody').innerHTML = body; if (bind) bind();
  }
  function signIn() {
    gate('Get Lehenga Ready', 'Sign in with the email your coach registered.',
      '<form id="lf" class="stack"><label class="f">Email<input id="lE" type="email" required autocomplete="username"></label><label class="f">Password<input id="lP" type="password" required minlength="8" autocomplete="current-password"></label>' +
      '<button class="btn pri" type="submit">Sign in</button><p id="lM" class="sm" style="color:var(--red);min-height:18px" role="status"></p></form>' +
      '<p class="xs dim" style="margin-top:auto">General wellness coaching. Not medical advice, diagnosis or treatment.</p>', function () {
      $('lf').addEventListener('submit', async function (e) {
        e.preventDefault(); var b = e.submitter; b.disabled = true; $('lM').textContent = '';
        var r = await sb.auth.signInWithPassword({ email: $('lE').value.trim(), password: $('lP').value }); b.disabled = false;
        if (r.error) { $('lM').textContent = r.error.message === 'Invalid login credentials' ? 'Email or password is incorrect.' : r.error.message; return; }
        start();
      });
    });
  }
  function setPassword() {
    gate('Set your password', 'Choose a new password to replace the temporary one.',
      '<form id="pf" class="stack"><label class="f">New password<input id="p1" type="password" required minlength="10" autocomplete="new-password"></label><label class="f">Confirm password<input id="p2" type="password" required minlength="10" autocomplete="new-password"></label>' +
      '<div class="xs dim">At least 10 characters.</div><button class="btn pri" type="submit">Save password</button><p id="pM" class="sm" style="color:var(--red)"></p></form>', function () {
      $('pf').addEventListener('submit', async function (e) {
        e.preventDefault(); if ($('p1').value !== $('p2').value) { $('pM').textContent = 'Passwords do not match.'; return; }
        var r = await sb.auth.updateUser({ password: $('p1').value, data: { must_change_password: false } });
        if (r.error) { $('pM').textContent = r.error.message; return; }
        U.toast('Password saved'); start();
      });
    });
  }
  async function consentGate() {
    var n = (await q(sb.from('consent_notices').select('*').eq('purpose', 'coaching_core').order('published_at', { ascending: false }).limit(1)) || [])[0];
    gate('Before we begin', 'Read how your information is used.', '<div class="notice">' + esc(n ? n.body : '') + '</div>' +
      '<label class="row nw sm" style="font-weight:600"><input type="checkbox" id="cOk"> I am 18 or older and I agree to this notice (version ' + esc(n ? n.version : '') + ')</label>' +
      '<button class="btn pri" id="cGo" disabled>Agree and continue</button><button class="btn ghost" id="cOut">Sign out</button>', function () {
      $('cOk').onchange = function () { $('cGo').disabled = !this.checked; };
      $('cGo').onclick = async function () { if (await q(sb.from('consents').insert({ client_id: cid(), notice_id: n.id, purpose: 'coaching_core', method: 'in_app' }))) start(); };
      $('cOut').onclick = signOut;
    });
  }
  async function signOut() { await sb.auth.signOut(); location.hash = ''; location.reload(); }

  async function start() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return signIn();
    var u = (await sb.auth.getUser()).data.user; S.user = u;
    if (u && u.user_metadata && u.user_metadata.must_change_password) return setPassword();
    var me = await q(sb.rpc('my_client'));
    if (!me || !me.length) {
      return gate('No programme found', 'This login is not linked to a programme. Contact your coach.', '<button class="btn" id="xo">Sign out</button>', function () { $('xo').onclick = signOut; });
    }
    S.me = me[0];
    var cons = await q(sb.from('consents').select('id').eq('client_id', cid()).eq('purpose', 'coaching_core').is('withdrawn_at', null));
    if (!cons || !cons.length) return consentGate();
    var r = await Promise.all([q(sb.from('targets').select('*').eq('client_id', cid()).order('created_at', { ascending: false }).limit(1)), q(sb.from('activities').select('*').eq('active', true).order('sort')), q(sb.from('sources').select('id, citation'))]);
    S.target = (r[0] || [])[0] || null; S.activities = r[1] || []; S.src = {}; (r[2] || []).forEach(function (x) { S.src[x.id] = x.citation; });
    document.title = S.me.program || 'Get Lehenga Ready';
    $('gate').classList.add('hidden'); $('app').classList.remove('hidden');
    $('cAv').innerHTML = U.av(S.me.full_name);
    $('tabbar').innerHTML = [['today', 'home', 'Today'], ['plan', 'utensils', 'Plan'], ['move', 'activity', 'Move'], ['progress', 'trend', 'Progress'], ['me', 'user', 'Me']].map(function (t) { return '<a href="#/' + t[0] + '" data-t="' + t[0] + '">' + I(t[1]) + t[2] + '</a>'; }).join('');
    route();
  }
  window.addEventListener('hashchange', function () { if (S.me) route(); });
  function cite(id) { return S.src && S.src[id] ? src(id, S.src[id]) : ''; }

  async function route() {
    U.close(); var v = location.hash.replace(/^#\/?/, '').split('/')[0] || 'today';
    [].forEach.call(document.querySelectorAll('[data-t]'), function (a) { a.classList.toggle('on', a.dataset.t === v); });
    var hr = +new Date(Date.now() + 330 * 60000).toISOString().slice(11, 13), first = String(S.me.full_name || '').split(' ')[0];
    $('cDate').textContent = new Date(Date.now() + 330 * 60000).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    $('cHi').textContent = { today: (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + ', ' + first, plan: 'Your plan', move: 'Move', progress: 'Progress', me: 'Me' }[v] || '';
    $('main').innerHTML = '<div class="empty">' + I('clock', 'l') + '</div>'; window.scrollTo(0, 0);
    try { await ({ today: vToday, plan: vPlan, move: vMove, progress: vProgress, me: vMe }[v] || vToday)(); } catch (e) { fail(e); }
  }

  /* ---------- shared loaders ---------- */
  async function weekPlan(ws) {
    var p = (await q(sb.from('plans').select('*').eq('client_id', cid()).eq('week_start', ws).eq('status', 'published').order('published_at', { ascending: false }).limit(1)) || [])[0];
    if (!p) return null;
    var meals = await q(sb.from('plan_meals').select('*, recipes(id, name, per_serving)').eq('plan_id', p.id)) || [];
    var alt = []; meals.forEach(function (m) { alt = alt.concat(m.alternative_recipe_ids || []); });
    var AM = {};
    if (alt.length) (await q(sb.from('recipes').select('id, name, per_serving').in('id', alt.filter(function (v, i, a) { return a.indexOf(v) === i; }))) || []).forEach(function (r) { AM[r.id] = r; });
    meals.sort(function (a, b) { return ORDER[a.slot] - ORDER[b.slot]; });
    return { p: p, meals: meals, alt: AM };
  }
  function kc(r, s) { return Math.round(((r && r.per_serving && r.per_serving.kcal) || 0) * (s || 1)); }

  /* ---------- Today ---------- */
  async function vToday() {
    var t = today(), ws = U.monday(t), di = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7;
    var r = await Promise.all([
      weekPlan(ws),
      q(sb.from('meal_logs').select('*, recipes(name)').eq('client_id', cid()).gte('eaten_at', t + 'T00:00:00+05:30').lt('eaten_at', U.addDays(t, 1) + 'T00:00:00+05:30').order('eaten_at')),
      q(sb.from('movement_logs').select('minutes, steps, kcal_gross_est, kcal_user').eq('client_id', cid()).eq('performed_on', t)),
      sb.from('daily_checkins').select('*').eq('client_id', cid()).eq('day', t).maybeSingle(),
      q(sb.from('pauses').select('*').eq('client_id', cid()).lte('starts_on', t).gte('ends_on', t))
    ]);
    var wp = r[0], logs = r[1] || [], mv = r[2] || [], ck = r[3].data || {}, pause = (r[4] || [])[0], tg = S.target || {};
    var todayMeals = wp ? wp.meals.filter(function (m) { return m.day_index === di; }) : [];
    var eaten = logs.reduce(function (s, l) { return s + (+l.kcal_est || 0); }, 0);
    var prot = 0; todayMeals.forEach(function (m) { var l = logs.find(function (x) { return x.plan_meal_id === m.id; }); if (l && l.adherence !== 'skipped') prot += ((l.recipe_id === m.recipe_id ? m.recipes : wp.alt[l.recipe_id]) || { per_serving: {} }).per_serving.protein_g * (l.servings || 1) || 0; });
    var mins = mv.reduce(function (s, x) { return s + (x.minutes || 0); }, 0), burn = mv.reduce(function (s, x) { return s + (+(x.kcal_user != null ? x.kcal_user : x.kcal_gross_est) || 0); }, 0), steps = mv.reduce(function (s, x) { return s + (x.steps || 0); }, 0);
    var me = S.me, h = '';
    if (pause) h += '<div class="alert gold">' + I('pause', 's') + 'On a break until ' + U.dt(pause.ends_on) + '</div>';
    if (me.event_date) {
      var left = Math.max(0, Math.round((new Date(me.event_date) - new Date(t)) / 864e5)), tot = me.start_date ? Math.max(1, Math.round((new Date(me.event_date) - new Date(me.start_date)) / 864e5)) : null;
      h += '<div class="hero"><div class="big">' + left + '</div><div style="flex:1"><div style="font-weight:800;font-size:16px">days to your ' + esc(evName()) + '</div><div class="sub">' + U.dt(me.event_date) + '</div>' +
        (tot ? '<div class="jbar"><b style="width:' + Math.min(100, Math.max(0, (tot - left) / tot * 100)) + '%"></b></div>' : '') + '</div></div>';
    }
    var pct = tg.kcal ? eaten / tg.kcal * 100 : 0;
    h += card('', '<div class="fuel">' + U.ring(pct, pct > 105 ? '#E29A2E' : '#0E6B5C', '<b>' + U.n0(eaten) + '</b><small>' + (tg.kcal ? 'of ' + U.n0(tg.kcal) : 'kcal') + '</small>').replace('class="ring"', 'class="ring xl"') +
      '<div class="stats"><div><div class="row sm"><span class="mut">Protein</span><span class="sp"></span><b>' + U.n0(prot) + (tg.protein_g ? ' / ' + tg.protein_g : '') + ' g</b></div><div class="mbar"><b style="width:' + (tg.protein_g ? Math.min(100, prot / tg.protein_g * 100) : 0) + '%;background:var(--blue)"></b></div></div>' +
      '<div><div class="row sm"><span class="mut">Active</span><span class="sp"></span><b>' + mins + ' min</b></div><div class="mbar"><b style="width:' + Math.min(100, mins / 30 * 100) + '%;background:var(--gold)"></b></div></div>' +
      '<div class="row sm"><span class="mut">' + (tg.kcal ? (eaten <= tg.kcal ? U.n0(tg.kcal - eaten) + ' kcal left' : U.n0(eaten - tg.kcal) + ' kcal over') : '') + '</span></div></div></div>');
    if (wp) {
      h += card('Today\'s meals', todayMeals.length ? todayMeals.map(function (m) {
        var l = logs.slice().reverse().find(function (x) { return x.plan_meal_id === m.id; }), mine = l && l.recorded_by === S.user.id;
        var st = !l ? ['', 'hover', 'clock'] : l.adherence === 'skipped' ? ['Skipped', 'red', 'x'] : l.adherence === 'swapped' ? ['Swapped', 'blue', 'copy'] : ['Done', 'pri', 'check'];
        var name = l && l.adherence === 'swapped' && wp.alt[l.recipe_id] ? wp.alt[l.recipe_id].name : m.recipes.name;
        return '<div class="mc' + (l ? ' done' : '') + '"><span class="st ' + (l ? 'tone-' + st[1] : '') + '" style="' + (l ? '' : 'background:var(--hover);color:var(--ink3)') + '">' + I(st[2], 's') + '</span><div class="sp"><div class="slot">' + esc(SLOT[m.slot]) + '</div><div class="nm" data-rec="' + m.recipe_id + '" data-sv="' + m.servings + '">' + esc(name) + '</div>' +
          '<div class="xs dim">' + (+m.servings !== 1 ? m.servings + ' servings · ' : '') + U.n0(kc(m.recipes, m.servings)) + ' kcal' + (m.note ? ' · ' + esc(m.note) : '') + '</div>' +
          (!l ? '<div class="acts"><button class="btn pri" data-done="' + m.id + '">' + I('check', 's') + 'Ate it</button>' + (m.alternative_recipe_ids.length ? '<button class="btn" data-swap="' + m.id + '">Swap</button>' : '') + '<button class="btn ghost" data-skip="' + m.id + '">Skip</button></div>'
            : '<div class="acts"><span class="pill ' + st[1] + '">' + st[0] + '</span>' + (mine ? '<button class="btn ghost" data-undo="' + l.id + '">Undo</button>' : '') + '</div>') + '</div></div>';
      }).join('') : '<div class="empty sm">No meals planned today</div>', '<button class="btn sm" id="addFood">' + I('plus', 's') + 'Other food</button>');
      if (wp.p.coach_note) h += card('From your coach', '<div style="white-space:pre-wrap">' + esc(wp.p.coach_note) + '</div>');
    } else {
      h += card('Today\'s meals', '<div class="empty">' + I('utensils', 'l') + 'Your coach is preparing this week\'s plan</div>', '<button class="btn sm" id="addFood">' + I('plus', 's') + 'Log food</button>');
    }
    var extra = logs.filter(function (l) { return !l.plan_meal_id; });
    if (extra.length) h += card('Also eaten', extra.map(function (l) { return '<div class="mc"><span class="st tone-gold">' + I('utensils', 's') + '</span><div class="sp"><div class="slot">' + esc(SLOT[l.slot] || '') + '</div><div class="nm">' + esc(l.recipes ? l.recipes.name : l.description) + '</div><div class="xs dim">' + (l.kcal_est != null ? U.n0(l.kcal_est) + ' kcal' : '') + '</div></div>' + (l.recorded_by === S.user.id ? '<button class="btn ghost sm ic" data-undo="' + l.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>'; }).join(''));
    var w = ck.water_l != null ? +ck.water_l : 0, wt = tg.water_l || 2.5;
    h += card('Check-in', '<div class="stack"><div class="row"><span class="ic" style="color:var(--blue)">' + I('drop') + '</span><b>Water</b><span class="sp"></span><div class="stepper"><button class="btn sm ic" data-w="-0.25">−</button><b id="wv">' + L(w) + ' L</b><button class="btn sm ic" data-w="0.25">+</button></div></div>' +
      '<div class="glasses" id="gl"></div>' +
      '<div class="row"><span style="color:var(--blue)">' + I('moon') + '</span><b>Sleep last night</b><span class="sp"></span><div class="stepper"><button class="btn sm ic" data-s="-0.5">−</button><b id="sv">' + (ck.sleep_h != null ? U.n1(ck.sleep_h) : '—') + ' h</b><button class="btn sm ic" data-s="0.5">+</button></div></div>' +
      scaleRow('Energy', 'energy', ck.energy, 'Low', 'High') + scaleRow('Mood', 'mood', ck.mood, 'Low', 'Great') + scaleRow('Hunger', 'hunger', ck.hunger, 'Not hungry', 'Very hungry') +
      '<button class="btn pri" id="ckGo">Save check-in</button></div>', ck.created_at ? '<span class="pill pri">' + I('check', 's') + 'Saved</span>' : '');
    h += card('Movement', '<div class="mstats" style="grid-template-columns:repeat(3,1fr)"><div><b>' + mins + '</b><span>minutes</span></div><div><b>' + U.n0(burn) + '</b><span>kcal</span></div><div><b>' + (steps ? U.n0(steps) : '—') + '</b><span>steps</span></div></div>', '<a class="btn sm" href="#/move">' + I('plus', 's') + 'Log</a>');
    $('main').innerHTML = h;

    var ckv = { water_l: ck.water_l != null ? +ck.water_l : null, sleep_h: ck.sleep_h != null ? +ck.sleep_h : null, energy: ck.energy, mood: ck.mood, hunger: ck.hunger };
    function glasses() { var n = Math.round((ckv.water_l || 0) / 0.25), m = Math.max(Math.round(wt / 0.25), n); $('gl').innerHTML = Array.apply(null, Array(m)).map(function (_, i) { return '<i class="' + (i < n ? 'f' : '') + '"></i>'; }).join(''); }
    glasses();
    on('[data-w]', 'click', function (b) { ckv.water_l = Math.max(0, Math.min(10, (ckv.water_l || 0) + +b.dataset.w)); $('wv').textContent = L(ckv.water_l) + ' L'; glasses(); });
    on('[data-s]', 'click', function (b) { ckv.sleep_h = Math.max(0, Math.min(14, (ckv.sleep_h == null ? 7 : ckv.sleep_h) + (ckv.sleep_h == null ? 0 : +b.dataset.s))); $('sv').textContent = U.n1(ckv.sleep_h) + ' h'; });
    on('[data-sc]', 'click', function (b) { ckv[b.dataset.sc] = +b.dataset.v; [].forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); });
    $('ckGo').onclick = async function () { if (await q(sb.from('daily_checkins').upsert(Object.assign({ client_id: cid(), day: t }, ckv), { onConflict: 'client_id,day' }))) { U.toast('Check-in saved'); vToday(); } };
    var mm = function (id) { return todayMeals.find(function (m) { return m.id === id; }); };
    async function logMeal(m, ad, rid) { if (await q(sb.from('meal_logs').insert({ client_id: cid(), eaten_at: new Date().toISOString(), slot: m.slot, plan_meal_id: m.id, recipe_id: ad === 'skipped' ? null : rid || m.recipe_id, servings: m.servings, adherence: ad }))) { U.toast(ad === 'skipped' ? 'Skipped' : 'Logged'); vToday(); } }
    on('[data-done]', 'click', function (b) { logMeal(mm(b.dataset.done), 'as_planned'); });
    on('[data-skip]', 'click', function (b) { logMeal(mm(b.dataset.skip), 'skipped'); });
    on('[data-swap]', 'click', function (b) {
      var m = mm(b.dataset.swap);
      U.open(U.dhead('Swap ' + SLOT[m.slot].toLowerCase()) + '<div class="res">' + m.alternative_recipe_ids.map(function (id) { var a = wp.alt[id]; return a ? '<button data-alt="' + id + '"><span class="sp"><b>' + esc(a.name) + '</b></span><span class="sm">' + U.n0(kc(a, m.servings)) + ' kcal</span></button>' : ''; }).join('') + '</div>', {}, function () {
        on('[data-alt]', 'click', function (x) { logMeal(m, 'swapped', x.dataset.alt); }, $('layer'));
      });
    });
    on('[data-undo]', 'click', async function (b) { if (await q(sb.from('meal_logs').delete().eq('id', b.dataset.undo))) vToday(); });
    on('[data-rec]', 'click', function (el) { recipeSheet(el.dataset.rec, +el.dataset.sv); });
    $('addFood').onclick = function () { foodDrawer(!!wp); };
  }
  function scaleRow(label, key, v, lo, hi) {
    return '<div><div class="sm" style="font-weight:700;margin-bottom:6px">' + label + '</div><div class="scale5">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-sc="' + key + '" data-v="' + n + '" class="' + (v === n ? 'on' : '') + '">' + n + '</button>'; }).join('') + '</div><div class="lbl5"><span>' + lo + '</span><span>' + hi + '</span></div></div>';
  }
  async function foodDrawer(hasPlan) {
    var recs = await q(sb.from('recipes').select('id, name, per_serving').eq('status', 'approved').order('name')) || [];
    var hr = new Date().getHours(), slot = hr < 10 ? 'breakfast' : hr < 12 ? 'mid_morning' : hr < 15 ? 'lunch' : hr < 19 ? 'evening_snack' : 'dinner';
    U.open(U.dhead(hasPlan ? 'Other food' : 'Log food') + '<label class="f">Meal<select id="fS">' + U.opt(SLOTS, slot) + '</select></label>' +
      '<div class="seg" id="fM"><button type="button" class="on" data-m="d">Describe</button><button type="button" data-m="r">From recipes</button></div>' +
      '<div id="fD" class="stack"><label class="f">What did you eat?<input id="fT" placeholder="e.g. 2 rotis, dal, salad"></label><label class="f">Your estimate (kcal)<input id="fK" type="number" min="0" max="5000"></label></div>' +
      '<div id="fR" class="stack hidden"><label class="f">Recipe<select id="fRec">' + U.opt(recs.map(function (r) { return [r.id, r.name + ' · ' + U.n0(kc(r)) + ' kcal']; })) + '</select></label><label class="f">Servings<input id="fN" type="number" step="0.5" min="0.5" max="5" value="1"></label></div>' +
      foot('fGo'), {}, function () {
      var mode = 'd';
      on('[data-m]', 'click', function (b) { mode = b.dataset.m; [].forEach.call($('fM').children, function (x) { x.classList.toggle('on', x === b); }); $('fD').classList.toggle('hidden', mode !== 'd'); $('fR').classList.toggle('hidden', mode !== 'r'); }, $('layer'));
      $('fGo').onclick = async function () {
        var row = { client_id: cid(), eaten_at: new Date().toISOString(), slot: val('fS'), adherence: hasPlan ? 'extra' : 'unplanned' };
        if (mode === 'd') { if (!val('fT')) return $('fT').reportValidity(); row.description = val('fT'); row.kcal_est = num('fK'); }
        else { row.recipe_id = val('fRec'); row.servings = num('fN') || 1; }
        if (await q(sb.from('meal_logs').insert(row))) { U.close(); U.toast('Logged'); vToday(); }
      };
    });
  }
  async function recipeSheet(id, sv) {
    var r = await Promise.all([q(sb.from('recipes').select('*').eq('id', id).single()), q(sb.from('recipe_ingredients').select('grams, foods(name)').eq('recipe_id', id).order('position'))]);
    var rec = r[0], ing = r[1] || []; if (!rec) return; sv = sv || 1; var ps = rec.per_serving || {};
    U.open(U.dhead(rec.name) + (rec.prep_method ? '<div class="sm dim">' + esc(rec.prep_method) + '</div>' : '') +
      '<div class="mstats"><div><b>' + U.n0(ps.kcal * sv) + '</b><span>kcal</span></div><div><b>' + U.n1(ps.protein_g * sv) + '</b><span>protein g</span></div><div><b>' + U.n1(ps.carb_g * sv) + '</b><span>carbs g</span></div><div><b>' + U.n1(ps.fat_g * sv) + '</b><span>fat g</span></div></div>' +
      '<h3>Ingredients <span class="xs dim">for ' + rec.servings + ' serving' + (rec.servings > 1 ? 's' : '') + '</span></h3><div class="feed">' + ing.map(function (i) { return '<div class="it" style="padding:8px 0"><span class="sp">' + esc(i.foods.name) + '</span><b class="sm">' + U.n0(i.grams) + ' g</b></div>'; }).join('') + '</div>' +
      ((rec.steps || []).length ? '<h3>Method</h3><ol style="padding-left:18px;display:flex;flex-direction:column;gap:8px">' + rec.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' : '') +
      '<div class="xs dim">Per serving: ' + (ps.grams ? ps.grams + ' g · ' : '') + 'fibre ' + U.n1(ps.fibre_g) + ' g · iron ' + (ps.iron_mg == null ? '—' : ps.iron_mg) + ' mg · calcium ' + U.n0(ps.calcium_mg) + ' mg ' + cite('IFCT_2017') + '</div>');
  }

  /* ---------- Plan ---------- */
  var PW = null, PD = null;
  async function vPlan() {
    var t = today(); if (!PW) PW = U.monday(t);
    var wp = await weekPlan(PW), di = (new Date(t + 'T00:00:00Z').getUTCDay() + 6) % 7;
    if (PD == null) PD = PW === U.monday(t) ? di : 0;
    var h = '<div class="row"><button class="btn ghost sm ic" id="pwP">' + I('chevl', 's') + '</button><b>Week of ' + U.dt(PW) + '</b><button class="btn ghost sm ic" id="pwN">' + I('chevr', 's') + '</button></div>';
    if (!wp) { $('main').innerHTML = h + '<div class="card empty">' + I('cal', 'l') + 'No plan for this week yet</div>'; bindW(); return; }
    h += '<div class="dchips">' + DAYS.map(function (d, i) { var dd = U.addDays(PW, i); return '<button data-d="' + i + '" class="' + (i === PD ? 'on' : '') + (dd === t ? ' today' : '') + '"><span>' + d + '</span>' + dd.slice(8) + '</button>'; }).join('') + '</div>';
    var dm = wp.meals.filter(function (m) { return m.day_index === PD; }), tot = dm.reduce(function (s, m) { return s + kc(m.recipes, m.servings); }, 0);
    h += card(DAYS[PD] + ', ' + U.dshort(U.addDays(PW, PD)), dm.length ? dm.map(function (m) {
      return '<div class="mc"><div class="sp"><div class="slot">' + esc(SLOT[m.slot]) + '</div><div class="nm" data-rec="' + m.recipe_id + '" data-sv="' + m.servings + '">' + esc(m.recipes.name) + '</div><div class="xs dim">' + (+m.servings !== 1 ? m.servings + ' servings · ' : '') + U.n0(kc(m.recipes, m.servings)) + ' kcal' + (m.note ? ' · ' + esc(m.note) : '') + '</div>' +
        (m.alternative_recipe_ids.length ? '<div class="xs" style="margin-top:4px;color:var(--blue)">Or: ' + m.alternative_recipe_ids.map(function (a) { return wp.alt[a] ? '<a data-rec="' + a + '" data-sv="' + m.servings + '" style="cursor:pointer;text-decoration:underline">' + esc(wp.alt[a].name) + '</a>' : ''; }).join(', ') + '</div>' : '') + '</div>' + I('chevr', 's') + '</div>';
    }).join('') : '<div class="empty sm">No meals planned</div>', '<span class="pill">' + U.n0(tot) + ' kcal</span>');
    if (wp.p.coach_note) h += card('From your coach', '<div style="white-space:pre-wrap">' + esc(wp.p.coach_note) + '</div>');
    if (wp.p.movement_note) h += card('Movement this week', '<div style="white-space:pre-wrap">' + esc(wp.p.movement_note) + '</div>');
    $('main').innerHTML = h; bindW();
    on('[data-d]', 'click', function (b) { PD = +b.dataset.d; vPlan(); });
    on('[data-rec]', 'click', function (el) { recipeSheet(el.dataset.rec, +el.dataset.sv); });
  }
  function bindW() { $('pwP').onclick = function () { PW = U.addDays(PW, -7); PD = 0; vPlan(); }; $('pwN').onclick = function () { PW = U.addDays(PW, 7); PD = 0; vPlan(); }; }

  /* ---------- Move ---------- */
  var CATS = [['walk', 'Walk'], ['run', 'Run'], ['cycle', 'Cycle'], ['yoga', 'Yoga'], ['strength', 'Strength'], ['dance', 'Dance'], ['sport', 'Sport'], ['home', 'Home'], ['custom', 'Other'], ['steps', 'Steps']];
  async function vMove() {
    var t = today();
    var r = await Promise.all([q(sb.rpc('client_daily', { cid: cid(), days: 14 })), q(sb.from('movement_logs').select('*, activities(display_name)').eq('client_id', cid()).order('performed_on', { ascending: false }).order('created_at', { ascending: false }).limit(30))]);
    var daily = r[0] || [], list = r[1] || [], kg = await currentKg();
    var wk = daily.slice(-7).reduce(function (s, x) { return s + (x.move_min || 0); }, 0), goal = (S.target && S.target.active_minutes_per_week) || 150;
    $('main').innerHTML = card('This week', '<div class="row" style="margin-bottom:8px"><b style="font-size:24px">' + wk + '</b><span class="mut">/ ' + goal + ' active minutes</span>' + cite('WHO_PA_2020') + '</div><div class="mbar" style="height:8px"><b style="width:' + Math.min(100, wk / goal * 100) + '%"></b></div><div id="chM" style="margin-top:12px"></div>') +
      card('Log activity', '<div class="stack"><div class="chips" id="mvC">' + CATS.map(function (c, i) { return '<button type="button" data-c="' + c[0] + '" class="' + (i ? '' : 'on') + '">' + c[1] + '</button>'; }).join('') + '</div>' +
        '<label class="f" id="mvAw">Activity<select id="mvA"></select></label><label class="f hidden" id="mvCw">What did you do?<input id="mvX"></label>' +
        '<div class="grid g2"><label class="f" id="mvMw">Minutes<input id="mvM" type="number" min="1" max="600" inputmode="numeric"></label><label class="f">Steps<input id="mvS" type="number" min="0" max="100000" inputmode="numeric"></label></div>' +
        '<div class="kpi" style="padding:12px"><span class="ic tone-gold">' + I('flame') + '</span><div class="sp"><div class="v" id="mvE">—</div><div class="k" id="mvEk">Estimated kcal</div></div>' + cite('COMPENDIUM_2024') + '</div>' +
        '<label class="f">Your own figure (kcal), if your watch shows one<input id="mvK" type="number" min="0" max="5000" inputmode="numeric"></label>' +
        '<div class="grid g2"><label class="f">Date<input id="mvD" type="date" value="' + t + '" max="' + t + '" min="' + U.addDays(t, -14) + '"></label><div class="row" style="align-items:flex-end"><button class="btn pri" id="mvGo" style="width:100%">Save</button></div></div></div>') +
      card('Recent', list.length ? '<div class="feed">' + list.map(function (l) {
        var k = l.kcal_user != null ? l.kcal_user : l.kcal_gross_est;
        return '<div class="it"><span class="ic tone-blue">' + I('activity', 's') + '</span><div class="sp"><b>' + esc(l.activities ? l.activities.display_name : (l.custom_activity || 'Steps')) + '</b><div class="xs dim">' + U.dshort(l.performed_on) + (l.minutes ? ' · ' + l.minutes + ' min' : '') + (l.steps ? ' · ' + U.n0(l.steps) + ' steps' : '') + (k != null ? ' · ' + U.n0(k) + ' kcal' : '') + '</div></div>' + (l.recorded_by === S.user.id ? '<button class="btn ghost sm ic" data-del="' + l.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>';
      }).join('') + '</div>' : '<div class="empty sm">Nothing logged yet</div>');
    U.bars($('chM'), daily.map(function (x) { return { l: U.dshort(x.day).split(' ')[0], v: x.move_min || 0, c: '#3F51B5' }; }), { unit: ' min', h: 150 });
    var c = 'walk';
    function fill() {
      $('mvAw').classList.toggle('hidden', c === 'custom' || c === 'steps'); $('mvCw').classList.toggle('hidden', c !== 'custom'); $('mvMw').classList.toggle('hidden', c === 'steps');
      $('mvA').innerHTML = S.activities.filter(function (a) { return a.category === c; }).map(function (a) { return '<option value="' + esc(a.code) + '">' + esc(a.display_name) + '</option>'; }).join(''); est();
    }
    function est() {
      var a = S.activities.find(function (x) { return x.code === val('mvA'); }), k = a && c !== 'custom' && c !== 'steps' ? E.movementKcal(a.met, kg, num('mvM')) : null;
      $('mvE').textContent = k ? k.gross : '—'; $('mvEk').textContent = k ? 'Estimated kcal · ' + a.met + ' MET' : 'Estimated kcal';
    }
    on('[data-c]', 'click', function (b) { c = b.dataset.c; [].forEach.call($('mvC').children, function (x) { x.classList.toggle('on', x === b); }); fill(); });
    $('mvA').onchange = est; $('mvM').oninput = est; fill();
    $('mvGo').onclick = async function () {
      var row = { client_id: cid(), performed_on: val('mvD'), activity_code: c === 'custom' || c === 'steps' ? null : val('mvA'), custom_activity: c === 'custom' ? val('mvX') : null, minutes: c === 'steps' ? null : num('mvM'), steps: num('mvS'), kcal_user: num('mvK') };
      if (c !== 'steps' && !row.minutes) return U.toast('Enter minutes', true);
      if (c === 'steps' && !row.steps) return U.toast('Enter steps', true);
      if (c === 'custom' && !row.custom_activity) return U.toast('Describe the activity', true);
      if (await q(sb.from('movement_logs').insert(row))) { U.toast('Activity saved'); vMove(); }
    };
    on('[data-del]', 'click', async function (b) { if (await q(sb.from('movement_logs').delete().eq('id', b.dataset.del))) vMove(); });
  }
  async function currentKg() { var m = await q(sb.from('measurements').select('weight_kg').eq('client_id', cid()).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1)); return m && m[0] ? +m[0].weight_kg : null; }

  /* ---------- Progress & badges ---------- */
  var SITES = [['chest_cm', 'Chest'], ['waist_cm', 'Waist'], ['hips_cm', 'Hips'], ['thighs_cm', 'Thighs'], ['arms_cm', 'Arms']];
  async function vProgress() {
    var r = await Promise.all([q(sb.from('measurements').select('*').eq('client_id', cid()).order('measured_on')), q(sb.rpc('client_daily', { cid: cid(), days: 90 }))]);
    var ms = r[0] || [], daily = r[1] || [], ws = ms.filter(function (m) { return m.weight_kg != null; });
    var w0 = ws.length ? +ws[0].weight_kg : null, w1 = ws.length ? +ws[ws.length - 1].weight_kg : null, goal = S.me.goal_weight_kg ? +S.me.goal_weight_kg : null;
    var inch = function (v) { return v == null ? null : v / 2.54; };
    var sites = SITES.map(function (s) { var v = ms.filter(function (m) { return m[s[0]] != null; }); if (!v.length) return ''; var a = inch(v[0][s[0]]), b = inch(v[v.length - 1][s[0]]); return '<div><b>' + U.n1(b) + '</b><span>' + s[1] + (v.length > 1 ? ' · ' + (b - a > 0 ? '+' : '') + U.n1(b - a) : '') + '</span></div>'; }).join('');
    var B = badges(daily, ws, goal);
    $('main').innerHTML = '<div class="grid g3" style="grid-template-columns:repeat(3,1fr)">' + mini(w1 == null ? '—' : U.n1(w1), 'kg now') + mini(w0 != null && w1 != null ? (w1 - w0 > 0 ? '+' : '') + U.n1(w1 - w0) : '—', 'kg change') + mini(goal ? U.n1(goal) : '—', 'goal kg') + '</div>' +
      card('Weight', '<div id="chW"></div>', '<button class="btn sm pri" id="wAdd">' + I('plus', 's') + 'Weigh-in</button>') +
      (sites ? card('Measurements', '<div class="mstats" style="grid-template-columns:repeat(' + Math.min(5, sites.split('<div>').length - 1) + ',1fr)">' + sites + '</div><div class="xs dim" style="margin-top:8px">Inches</div>') : '') +
      card('Badges', '<div class="badges">' + B.map(function (b, i) { return '<div class="bdg' + (b.got ? '' : ' off') + '" data-b="' + i + '"><span class="md">' + I(b.ic) + '</span><b>' + esc(b.n) + '</b></div>'; }).join('') + '</div>', '<span class="pill gold">' + B.filter(function (b) { return b.got; }).length + ' / ' + B.length + '</span>');
    U.line($('chW'), ws.map(function (m) { return { x: m.measured_on, y: m.weight_kg }; }), { goal: goal, unit: ' kg', h: 200, xEnd: S.me.event_date });
    $('wAdd').onclick = weighDrawer;
    on('[data-b]', 'click', function (el) { var b = B[+el.dataset.b]; if (b.got) shareBadge(b); });
  }
  function mini(v, k) { return '<div class="card" style="padding:12px;text-align:center"><div style="font-size:20px;font-weight:800">' + esc(v) + '</div><div class="xs dim">' + k + '</div></div>'; }
  function runMax(days, ok) { var best = 0, cur = 0; days.forEach(function (d) { if (ok(d)) { cur++; best = Math.max(best, cur); } else cur = 0; }); return best; }
  function badges(daily, ws, goal) {
    var logged = function (d) { return d.meals > 0 || d.move_min > 0 || d.water != null || d.energy != null; };
    var streak = runMax(daily, logged), anyLog = daily.some(logged);
    var onPlan = runMax(daily, function (d) { return d.on_plan > 0 && d.off_plan === 0 && d.skipped === 0; });
    var wt = (S.target && S.target.water_l) || 2.5, water = runMax(daily, function (d) { return d.water != null && +d.water >= wt; });
    var active = 0; for (var i = 6; i < daily.length; i++) { var s = 0; for (var j = i - 6; j <= i; j++) s += daily[j].move_min || 0; active = Math.max(active, s); }
    var lost = ws.length > 1 ? +ws[0].weight_kg - Math.min.apply(0, ws.map(function (m) { return +m.weight_kg; })) : 0;
    var half = goal && ws.length > 1 && +ws[0].weight_kg > goal ? (+ws[0].weight_kg - +ws[ws.length - 1].weight_kg) / (+ws[0].weight_kg - goal) >= 0.5 : false;
    return [
      { n: 'First log', ic: 'star', got: anyLog }, { n: '3-day streak', ic: 'flame', got: streak >= 3 }, { n: '7-day streak', ic: 'flame', got: streak >= 7 },
      { n: '30-day streak', ic: 'flame', got: streak >= 30 }, { n: 'On plan for 3 days', ic: 'check', got: onPlan >= 3 }, { n: 'On plan for 7 days', ic: 'check', got: onPlan >= 7 },
      { n: 'Hydrated week', ic: 'drop', got: water >= 7 }, { n: '150 active minutes', ic: 'activity', got: active >= 150 }, { n: 'Second weigh-in', ic: 'scale', got: ws.length >= 2 },
      { n: 'First kilo', ic: 'trend', got: lost >= 1 }, { n: 'Three kilos', ic: 'trend', got: lost >= 3 }, { n: 'Halfway there', ic: 'target', got: half }
    ];
  }
  function shareBadge(b) {
    var prog = S.me.program || 'Get Lehenga Ready', text = 'I earned the "' + b.n + '" badge on ' + prog + '.';
    U.open(U.dhead('Badge') + '<div class="share-card"><span class="md">' + I(b.ic) + '</span><div style="font-size:20px;font-weight:800">' + esc(b.n) + '</div><div class="sm" style="opacity:.85">' + esc(prog) + '</div></div>' +
      '<div class="row"><span class="sp"></span><button class="btn" id="bCopy">' + I('copy', 's') + 'Copy</button><button class="btn pri" id="bShare">' + I('send', 's') + 'Share</button></div>', { center: true }, function () {
      $('bShare').onclick = async function () { if (navigator.share) { try { await navigator.share({ title: b.n, text: text }); } catch (e) { /* cancelled */ } } else { copy(); } };
      $('bCopy').onclick = copy;
      function copy() { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { U.toast('Copied'); }, function () { U.toast('Copy not available', true); }); }
    });
  }
  function weighDrawer() {
    var t = today();
    U.open(U.dhead('Weigh-in') + '<div class="grid g2"><label class="f">Date<input id="wD" type="date" value="' + t + '" max="' + t + '" min="' + U.addDays(t, -14) + '"></label><label class="f">Weight (kg)<input id="wW" type="number" step="0.1" min="30" max="250" inputmode="decimal"></label></div>' +
      '<h3>Measurements (inches)</h3><div class="grid g3" style="grid-template-columns:repeat(3,1fr)">' + SITES.map(function (s) { return '<label class="f">' + s[1] + '<input id="w' + s[1] + '" type="number" step="0.1" min="5" max="80" inputmode="decimal"></label>'; }).join('') + '</div>' +
      '<div class="xs dim">Same time of day, before breakfast.</div>' + foot('wGo'), {}, function () {
      $('wGo').onclick = async function () {
        var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
        var row = { client_id: cid(), measured_on: val('wD'), weight_kg: num('wW'), chest_cm: cm('wChest'), waist_cm: cm('wWaist'), hips_cm: cm('wHips'), thighs_cm: cm('wThighs'), arms_cm: cm('wArms') };
        if (row.weight_kg == null && !SITES.some(function (s) { return row[s[0]] != null; })) return U.toast('Enter at least one value', true);
        if (await q(sb.from('measurements').insert(row))) { U.close(); U.toast('Saved'); vProgress(); }
      };
    });
  }

  /* ---------- Me ---------- */
  var KIND = [['access', 'A copy of my data'], ['correction', 'Correct my data'], ['erasure', 'Delete my data'], ['grievance', 'Raise a complaint'], ['nominate', 'Nominate someone']];
  var KL = {}; KIND.forEach(function (k) { KL[k[0]] = k[1]; }); KL.withdraw_consent = 'Consent withdrawn';
  var PR = [['wedding_function', 'Wedding function'], ['travel', 'Travel'], ['illness', 'Illness'], ['family', 'Family'], ['work', 'Work'], ['other', 'Other']];
  async function vMe() {
    var r = await Promise.all([q(sb.from('consents').select('*, consent_notices(version, body)').eq('client_id', cid()).order('granted_at', { ascending: false })), q(sb.from('data_requests').select('*').eq('client_id', cid()).order('received_at', { ascending: false })), q(sb.from('pauses').select('*').eq('client_id', cid()).gte('ends_on', today()).order('starts_on'))]);
    var cons = r[0] || [], reqs = r[1] || [], ps = r[2] || [], me = S.me, tg = S.target, PRL = {}; PR.forEach(function (x) { PRL[x[0]] = x[1]; });
    var PURP = { coaching_core: 'Coaching', health_disclosure: 'Health information', progress_photos: 'Progress photos', testimonial_use: 'Testimonials' };
    var RS = { open: ['Received', 'gold'], in_progress: ['In progress', 'blue'], closed: ['Closed', 'pri'] };
    $('main').innerHTML =
      '<div class="card"><div class="row nw">' + U.av(me.full_name, 'l') + '<div><h2>' + esc(me.full_name) + '</h2><div class="sm dim">' + esc(me.email || S.user.email) + '</div><div class="row" style="margin-top:6px"><span class="pill pri">' + esc(me.program || '') + '</span>' + (me.event_date ? '<span class="pill">' + esc(evName().replace(/^./, function (c) { return c.toUpperCase(); })) + ' · ' + U.dshort(me.event_date) + '</span>' : '') + '</div></div></div></div>' +
      card('Your coach', '<div class="row nw">' + U.av(me.coach_name || 'Coach') + '<div><b>' + esc(me.coach_name || '—') + '</b><div class="sm dim">' + esc(me.coach_credentials || '') + '</div></div></div>') +
      (tg ? card('Daily targets', '<div class="mstats"><div><b>' + U.n0(tg.kcal) + '</b><span>kcal</span></div><div><b>' + tg.protein_g + '</b><span>protein g</span></div><div><b>' + (tg.water_l || '—') + '</b><span>water L</span></div><div><b>' + (tg.steps_per_day ? U.n0(tg.steps_per_day) : '—') + '</b><span>steps</span></div></div><div class="xs dim" style="margin-top:8px">Set by your coach on ' + U.dt(tg.created_at) + ' ' + cite('ICMR_NIN_2020') + '</div>') : '') +
      card('Breaks', ps.length ? '<div class="feed">' + ps.map(function (p) { return '<div class="it"><span class="ic tone-gold">' + I('pause', 's') + '</span><div class="sp"><b>' + esc(PRL[p.reason]) + '</b><div class="xs dim">' + U.dshort(p.starts_on) + ' – ' + U.dt(p.ends_on) + (p.note ? ' · ' + esc(p.note) : '') + '</div></div>' + (p.created_by === S.user.id ? '<button class="btn ghost sm ic" data-pdel="' + p.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>'; }).join('') + '</div>' : '<div class="empty sm">No breaks planned</div>', '<button class="btn sm" id="pAdd">' + I('plus', 's') + 'Plan a break</button>') +
      card('Privacy', '<div class="feed">' + cons.map(function (c) { return '<div class="it"><span class="ic tone-' + (c.withdrawn_at ? 'red' : 'pri') + '">' + I(c.withdrawn_at ? 'x' : 'check', 's') + '</span><div class="sp"><b>' + esc(PURP[c.purpose] || c.purpose) + '</b><div class="xs dim">' + (c.withdrawn_at ? 'Withdrawn ' + U.dt(c.withdrawn_at) : 'Given ' + U.dt(c.granted_at)) + ' · v' + esc(c.consent_notices ? c.consent_notices.version : '') + '</div></div><button class="btn ghost sm" data-read="' + c.id + '">Read</button>' + (c.withdrawn_at ? '' : '<button class="btn ghost sm" data-wd="' + c.id + '" data-p="' + c.purpose + '" style="color:var(--red)">Withdraw</button>') + '</div>'; }).join('') + '</div>' +
        '<h3 style="margin:14px 0 6px">Your requests</h3>' + (reqs.length ? '<div class="feed">' + reqs.map(function (x) { var s = RS[x.status]; return '<div class="it"><div class="sp"><b>' + esc(KL[x.kind] || x.kind) + '</b><div class="xs dim">' + U.dt(x.received_at) + (x.resolution ? ' · ' + esc(x.resolution) : '') + '</div></div><span class="pill ' + s[1] + '">' + s[0] + '</span></div>'; }).join('') + '</div>' : '<div class="sm dim">None</div>'),
        '<button class="btn sm" id="rAdd">' + I('shield', 's') + 'Make a request</button>') +
      card('', '<div class="stack"><button class="btn" id="pwC">' + I('lock', 's') + 'Change password</button><button class="btn danger" id="so">' + I('logout', 's') + 'Sign out</button></div>') +
      '<p class="xs dim" style="text-align:center;padding:4px 10px">General wellness coaching. Not medical advice, diagnosis or treatment. For any health concern, consult a registered medical practitioner.</p>';
    $('so').onclick = signOut;
    $('pwC').onclick = function () {
      U.open(U.dhead('Change password') + '<label class="f">New password<input id="np1" type="password" minlength="10" autocomplete="new-password"></label><label class="f">Confirm<input id="np2" type="password" minlength="10" autocomplete="new-password"></label>' + foot('npGo'), { center: true }, function () {
        $('npGo').onclick = async function () { var a = $('np1').value; if (a.length < 10) return U.toast('At least 10 characters', true); if (a !== $('np2').value) return U.toast('Passwords do not match', true); var x = await sb.auth.updateUser({ password: a }); if (x.error) return fail(x.error); U.close(); U.toast('Password changed'); };
      });
    };
    $('pAdd').onclick = function () {
      var t = today();
      U.open(U.dhead('Plan a break') + '<div class="grid g2"><label class="f">From<input id="bA" type="date" value="' + t + '" min="' + t + '"></label><label class="f">To<input id="bB" type="date" min="' + t + '"></label></div><label class="f">Reason<select id="bR">' + U.opt(PR) + '</select></label><label class="f">Note for your coach<input id="bN"></label>' + foot('bGo'), { center: true }, function () {
        $('bGo').onclick = async function () { if (!val('bA') || !val('bB')) return U.toast('Choose both dates', true); if (await q(sb.from('pauses').insert({ client_id: cid(), starts_on: val('bA'), ends_on: val('bB'), reason: val('bR'), note: val('bN') }))) { U.close(); U.toast('Break saved'); vMe(); } };
      });
    };
    on('[data-pdel]', 'click', async function (b) { if (await q(sb.from('pauses').delete().eq('id', b.dataset.pdel))) vMe(); });
    on('[data-read]', 'click', function (b) { var c = cons.find(function (x) { return x.id === b.dataset.read; }); U.open(U.dhead((PURP[c.purpose] || c.purpose) + ' · v' + (c.consent_notices ? c.consent_notices.version : '')) + '<div class="notice" style="max-height:none">' + esc(c.consent_notices ? c.consent_notices.body : '') + '</div>'); });
    on('[data-wd]', 'click', function (b) {
      var core = b.dataset.p === 'coaching_core';
      U.confirm('Withdraw consent?', core ? 'Coaching stops, your plan is withdrawn and your data is queued for deletion.' : 'Your health information is deleted now.', 'Withdraw', true).then(async function (ok) {
        if (ok && await q(sb.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', b.dataset.wd))) { U.toast('Consent withdrawn'); if (core) start(); else vMe(); }
      });
    });
    $('rAdd').onclick = function () {
      U.open(U.dhead('Make a request') + '<label class="f">Request<select id="rK">' + U.opt(KIND) + '</select></label><label class="f">Details<textarea id="rD" rows="4"></textarea></label>' + cite('DPDP_2023') + foot('rGo', 'Send'), { center: true }, function () {
        $('rGo').onclick = async function () { if (await q(sb.from('data_requests').insert({ client_id: cid(), kind: val('rK'), details: val('rD') }))) { U.close(); U.toast('Request sent'); vMe(); } };
      });
    };
  }

  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') S.me = null; });
  document.addEventListener('DOMContentLoaded', start);
})();
