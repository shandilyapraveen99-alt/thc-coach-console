/* Coach console — core, Today, Clients, Add client. Every rule is enforced again in the database. */
(function () {
  'use strict';
  var C = window.THC_CONFIG, E = window.Engine, U = window.UI, $ = U.$, esc = U.esc, I = U.icon;
  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
  var S = { me: null, programs: [], sources: {}, activities: [], notices: [], roster: null };
  var A = window.APP = { sb: sb, S: S, views: {} };

  function fail(e) { var m = (e && (e.message || e.error_description)) || 'Something went wrong'; U.toast(m, true); if (window.console) console.error(e); return null; }
  async function q(p) { var r = await p; if (r.error) { fail(r.error); return null; } return r.data == null ? true : r.data; }
  async function one(p) { var r = await p; if (r.error) { fail(r.error); return undefined; } return r.data; }
  function on(sel, ev, fn, scope) { [].forEach.call((scope || document).querySelectorAll(sel), function (el) { el.addEventListener(ev, function (e) { fn(el, e); }); }); }
  function go(h) { location.hash = h; }
  function src(id) { var s = S.sources[id]; return s ? '<span class="tip" title="' + esc(s.citation) + '">' + I('info', 's') + '</span>' : ''; }

  var SLOTS = [['on_waking', 'On waking'], ['breakfast', 'Breakfast'], ['mid_morning', 'Mid-morning'], ['lunch', 'Lunch'], ['evening_snack', 'Evening snack'], ['dinner', 'Dinner'], ['before_bed', 'Before bed'], ['pre_workout', 'Pre-workout'], ['post_workout', 'Post-workout'], ['travel', 'Travel / on the go']];
  var SLOT = {}; SLOTS.forEach(function (s) { SLOT[s[0]] = s[1]; });
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var DIET = [['veg', 'Vegetarian'], ['egg', 'Eggetarian'], ['nonveg', 'Non-vegetarian'], ['vegan', 'Vegan'], ['jain', 'Jain'], ['halal', 'Halal']];
  var DIET_L = {}; DIET.forEach(function (d) { DIET_L[d[0]] = d[1]; });
  var DIET_BLOCK = { veg: ['meat', 'fish', 'egg', 'pork'], egg: ['meat', 'fish', 'pork'], nonveg: [], vegan: ['meat', 'fish', 'egg', 'dairy', 'honey', 'pork'], jain: ['meat', 'fish', 'egg', 'root', 'fungi', 'honey', 'pork'], halal: ['pork', 'alcohol'] };
  function conflicts(diet, tags) { var b = DIET_BLOCK[diet] || []; return (tags || []).filter(function (t) { return b.indexOf(t) >= 0; }); }
  var FLAG = {
    consent_missing: ['Consent missing', 'red', 3], safety_screen_missing: ['Safety screen due', 'red', 3], clearance_required: ['Clearance needed', 'red', 3],
    rapid_loss: ['Losing too fast', 'red', 3], weight_rising: ['Weight rising', 'gold', 2], no_logs_48h: ['Not logging', 'gold', 2], low_energy: ['Low energy', 'gold', 2],
    new_signup: ['New sign-up', 'pri', 2], unread_message: ['New message', 'blue', 2], review_due: ['Review due', 'blue', 1], no_published_plan: ['Plan not sent', 'blue', 1], weigh_in_due: ['Weigh-in due', 'blue', 1], event_within_14d: ['Event soon', 'pri', 1]
  };
  function flagPills(arr, max) {
    var f = (arr || []).slice().sort(function (a, b) { return ((FLAG[b] || [])[2] || 0) - ((FLAG[a] || [])[2] || 0); });
    var extra = max && f.length > max ? f.length - max : 0; if (max) f = f.slice(0, max);
    return f.map(function (k) { var d = FLAG[k] || [k, '']; return '<span class="pill ' + d[1] + '"><span class="dot"></span>' + esc(d[0]) + '</span>'; }).join(' ') + (extra ? ' <span class="pill">+' + extra + '</span>' : '');
  }
  function severity(r) { return Math.max.apply(0, [0].concat((r.flags || []).map(function (f) { return (FLAG[f] || [])[2] || 0; }))); }
  var PLAN_ST = { draft: ['In progress', 'gold'], approved: ['Ready to send', 'blue'], published: ['Sent', 'pri'], archived: ['Archived', ''] };
  function planPill(s) { if (!s) return '<span class="pill">No plan</span>'; var p = PLAN_ST[s]; return '<span class="pill ' + p[1] + '">' + p[0] + '</span>'; }
  var EN_ST = { trial: 'Trial', active: 'Active', paused: 'Paused', completed: 'Completed', withdrawn: 'Withdrawn' };
  function wa(num, text) { var d = String(num || '').replace(/\D/g, ''); if (!d) return null; if (d.length === 10) d = '91' + d; return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : ''); }
  function waBtn(r, cls) { var u = wa(r.whatsapp || r.phone, 'Hi ' + String(r.full_name || '').split(' ')[0] + ', '); return u ? '<a class="btn ' + (cls || 'sm') + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="WhatsApp">' + I('chat', 's') + '</a>' : ''; }
  function rate(v) { if (v == null) return '<span class="dim">—</span>'; var s = (v > 0 ? '+' : '') + U.n1(v); return '<span style="color:' + (v <= -1 ? 'var(--red)' : v > 0.1 ? 'var(--gold-d)' : 'var(--pri-d)') + ';font-weight:700">' + s + '</span>'; }
  async function roster(force) { if (!S.roster || force) S.roster = (await q(sb.rpc('coach_roster'))) || []; return S.roster; }

  Object.assign(A, { q: q, one: one, fail: fail, on: on, go: go, src: src, SLOTS: SLOTS, SLOT: SLOT, DAYS: DAYS, DIET: DIET, DIET_L: DIET_L, conflicts: conflicts,
    FLAG: FLAG, flagPills: flagPills, severity: severity, PLAN_ST: PLAN_ST, planPill: planPill, EN_ST: EN_ST, wa: wa, waBtn: waBtn, rate: rate, roster: roster });

  /* ---------- shell ---------- */
  $('lgMark').innerHTML = I('leaf'); $('brMark').innerHTML = I('leaf'); $('srIc').innerHTML = I('search', 's');
  $('logout').innerHTML = I('logout'); $('tbAdd').innerHTML = I('plus', 's') + '<span>Add client</span>';
  function nav() {
    var items = [['today', 'home', 'Today'], ['clients', 'users', 'Clients'], [null, null, 'Library'], ['recipes', 'utensils', 'Recipes'], ['templates', 'layers', 'Meal templates'], ['activities', 'activity', 'Activities'], ['sources', 'book', 'Sources']];
    if (S.me.role === 'admin') items.push([null, null, 'Workspace'], ['admin', 'shield', 'Admin']);
    var urgent = (S.roster || []).filter(function (r) { return severity(r) >= 3; }).length;
    $('nav').innerHTML = items.map(function (n) {
      if (!n[0]) return '<div class="grp">' + n[2] + '</div>';
      return '<a href="#/' + n[0] + '" data-nav="' + n[0] + '">' + I(n[1]) + '<span class="lbl">' + n[2] + '</span>' + (n[0] === 'clients' && urgent ? '<span class="badge">' + urgent + '</span>' : '') + '</a>';
    }).join('');
  }
  A.nav = nav;

  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault(); $('loginMsg').textContent = ''; var b = e.submitter; if (b) b.disabled = true;
    var r = await sb.auth.signInWithPassword({ email: $('lEmail').value.trim(), password: $('lPass').value });
    if (b) b.disabled = false;
    if (r.error) { $('loginMsg').textContent = r.error.message === 'Invalid login credentials' ? 'Email or password is incorrect.' : r.error.message; return; }
    start();
  });
  $('logout').addEventListener('click', async function () { await sb.auth.signOut(); location.hash = ''; location.reload(); });

  async function start() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) { $('login').classList.remove('hidden'); $('shell').classList.add('hidden'); return; }
    var p = await one(sb.from('profiles').select('*').eq('id', s.user.id).maybeSingle());
    if (!p || ['coach', 'admin'].indexOf(p.role) < 0 || !p.active) {
      await sb.auth.signOut(); $('shell').classList.add('hidden');
      $('login').classList.remove('hidden'); $('loginMsg').textContent = 'This account does not have coach access.';
      return;
    }
    S.me = p;
    var res = await Promise.all([
      q(sb.from('programs').select('*').eq('active', true).order('name')),
      q(sb.from('sources').select('*')),
      q(sb.from('activities').select('*').eq('active', true).order('sort')),
      q(sb.from('consent_notices').select('*').order('published_at', { ascending: false })),
      roster(true)
    ]);
    S.programs = res[0] || []; (res[1] || []).forEach(function (x) { S.sources[x.id] = x; }); S.activities = res[2] || []; S.notices = res[3] || [];
    $('meName').textContent = p.full_name || p.email; $('meRole').textContent = p.role === 'admin' ? 'Admin' : 'Coach';
    $('meAv').outerHTML = U.av(p.full_name || p.email).replace('class="av ', 'id="meAv" class="av ');
    nav();
    $('login').classList.add('hidden'); $('shell').classList.remove('hidden');
    route();
  }
  window.addEventListener('hashchange', function () { if (S.me) route(); });

  async function route() {
    U.close(); $('sres').classList.add('hidden');
    var h = location.hash.replace(/^#\/?/, '').split('/'), v = h[0] || 'today';
    [].forEach.call(document.querySelectorAll('[data-nav]'), function (a) { a.classList.toggle('on', a.dataset.nav === v || (v === 'new-client' && a.dataset.nav === 'clients')); });
    var m = $('main'); m.innerHTML = '<div class="empty">' + I('clock', 'l') + '</div>'; window.scrollTo(0, 0);
    try {
      if (v === 'today') return await viewToday();
      if (v === 'clients' && h[1]) return await A.views.client(h[1], h[2] || 'overview');
      if (v === 'clients') return await viewClients();
      if (v === 'new-client') return viewNewClient();
      if (v === 'recipes' && h[1]) return await A.views.recipe(h[1]);
      if (v === 'recipes') return await A.views.recipes();
      if (v === 'templates') return await A.views.templates();
      if (v === 'activities') return A.views.activities();
      if (v === 'sources') return await A.views.sources();
      if (v === 'admin' && S.me.role === 'admin') return await A.views.admin(h[1] || 'team');
      m.innerHTML = '<div class="empty">' + I('search', 'l') + 'Page not found<a class="btn" href="#/today">Go to Today</a></div>';
    } catch (e) { fail(e); }
  }
  A.route = route;

  /* ---------- search ---------- */
  var st;
  $('sq').addEventListener('input', function () {
    clearTimeout(st); st = setTimeout(async function () {
      var v = $('sq').value.trim().toLowerCase(), box = $('sres');
      if (v.length < 2) { box.classList.add('hidden'); return; }
      var cl = (S.roster || []).filter(function (r) { return r.full_name.toLowerCase().indexOf(v) >= 0; }).slice(0, 6);
      var rc = (await q(sb.from('recipes').select('id, name, status').ilike('name', '%' + v.replace(/[%_,()]/g, ' ') + '%').limit(5))) || [];
      box.innerHTML = cl.map(function (r) { return '<a href="#/clients/' + r.client_id + '">' + U.av(r.full_name) + '<span><b>' + esc(r.full_name) + '</b><br><span class="xs dim">' + esc(r.program) + '</span></span></a>'; }).join('') +
        rc.map(function (r) { return '<a href="#/recipes/' + r.id + '"><span class="score tone-gold" style="width:36px;height:36px">' + I('utensils', 's') + '</span><span><b>' + esc(r.name) + '</b><br><span class="xs dim">Recipe</span></span></a>'; }).join('') ||
        '<div class="empty sm">No matches</div>';
      box.classList.remove('hidden');
    }, 200);
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('.search') && !e.target.closest('#sres')) $('sres').classList.add('hidden'); });
  $('sres').addEventListener('click', function () { $('sq').value = ''; });

  /* ---------- Today ---------- */
  async function viewToday() {
    var rows = await roster(true); nav();
    var feedP = Promise.all([
      q(sb.from('meal_logs').select('client_id, eaten_at, slot, adherence, kcal_est, description, recipes(name), clients(full_name)').order('eaten_at', { ascending: false }).limit(10)),
      q(sb.from('movement_logs').select('client_id, performed_on, created_at, minutes, steps, custom_activity, activities(display_name), clients(full_name)').order('created_at', { ascending: false }).limit(6)),
      q(sb.from('measurements').select('client_id, measured_on, created_at, weight_kg, clients(full_name)').not('weight_kg', 'is', null).order('created_at', { ascending: false }).limit(5))
    ]);
    var hr = +new Date(Date.now() + 330 * 60000).toISOString().slice(11, 13);
    var hi = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var attn = rows.filter(function (r) { return severity(r) >= 2; }).sort(function (a, b) { return severity(b) - severity(a) || b.priority - a.priority; });
    var routine = rows.filter(function (r) { return severity(r) === 1; });
    var adh = rows.filter(function (r) { return r.adherence_7d != null; }), avgAdh = adh.length ? Math.round(adh.reduce(function (s, r) { return s + r.adherence_7d; }, 0) / adh.length) : null;
    var soon = rows.filter(function (r) { return r.days_to_event != null && r.days_to_event >= 0; }).sort(function (a, b) { return a.days_to_event - b.days_to_event; });
    var toSend = rows.filter(function (r) { return r.plan_status !== 'published'; });
    var d = new Date(Date.now() + 330 * 60000);
    $('main').innerHTML =
      '<div class="head"><div><div class="sm dim">' + d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + '</div><h1>' + hi + ', ' + esc((S.me.full_name || '').split(' ')[0]) + '</h1></div></div>' +
      '<div class="grid g4">' +
      kpi('users', 'pri', rows.length, 'Active clients') + kpi('alert', attn.length ? 'red' : 'pri', attn.length, 'Need attention') +
      kpi('check', 'blue', avgAdh == null ? '—' : avgAdh + '%', 'On-plan meals, 7 days') + kpi('cal', 'gold', soon.filter(function (r) { return r.days_to_event <= 30; }).length, 'Events in 30 days') + '</div>' +
      '<div class="grid g-main" style="margin-top:14px"><div class="stack">' +
      '<div class="card"><div class="card-h"><h2>Needs attention</h2><span class="sp"></span><a class="btn ghost sm" href="#/clients">All clients' + I('chevr', 's') + '</a></div>' +
      (attn.length ? '<div class="feed">' + attn.map(attnRow).join('') + '</div>' : '<div class="empty">' + I('check', 'l') + 'Everyone is on track</div>') + '</div>' +
      '<div class="card"><div class="card-h"><h2>Routine</h2><span class="pill">' + routine.length + '</span></div>' +
      (routine.length ? '<div class="feed">' + routine.map(attnRow).join('') + '</div>' : '<div class="empty sm">Nothing due</div>') + '</div></div>' +
      '<div class="stack"><div class="card"><div class="card-h"><h2>Upcoming events</h2></div>' +
      (soon.length ? '<div class="feed">' + soon.slice(0, 6).map(function (r) {
        return '<a class="it" href="#/clients/' + r.client_id + '">' + U.av(r.full_name) + '<div class="sp"><b>' + esc(r.full_name) + '</b><div class="xs dim">' + U.dt(r.event_date) + '</div></div><div style="text-align:right"><b style="font-size:18px;color:var(--gold-d)">' + r.days_to_event + '</b><div class="xs dim">days</div></div></a>';
      }).join('') + '</div>' : '<div class="empty sm">No dates set</div>') + '</div>' +
      '<div class="card"><div class="card-h"><h2>Plans to send this week</h2><span class="pill ' + (toSend.length ? 'gold' : 'pri') + '">' + toSend.length + '</span></div>' +
      (toSend.length ? '<div class="feed">' + toSend.map(function (r) { return '<a class="it" href="#/clients/' + r.client_id + '/nutrition">' + U.av(r.full_name) + '<div class="sp"><b>' + esc(r.full_name) + '</b></div>' + planPill(r.plan_status) + '</a>'; }).join('') + '</div>' : '<div class="empty sm">All plans sent</div>') + '</div>' +
      '<div class="card"><div class="card-h"><h2>Latest activity</h2></div><div class="feed" id="feed"><div class="empty sm">' + I('clock') + '</div></div></div></div></div>';
    on('[data-review]', 'click', function (b) { var r = rows.find(function (x) { return x.client_id === b.dataset.review; }); A.reviewDrawer(r.client_id, r.full_name, function () { viewToday(); }); });
    var f = await feedP, items = [];
    (f[0] || []).forEach(function (l) { items.push({ t: l.eaten_at, c: l.client_id, n: l.clients && l.clients.full_name, ic: 'utensils', tone: l.adherence === 'skipped' ? 'red' : l.adherence === 'as_planned' || l.adherence === 'swapped' ? 'pri' : 'gold', s: SLOT[l.slot] + ': ' + (l.recipes ? l.recipes.name : l.description || '') + (l.adherence === 'skipped' ? ' (skipped)' : '') }); });
    (f[1] || []).forEach(function (l) { items.push({ t: l.created_at, c: l.client_id, n: l.clients && l.clients.full_name, ic: 'activity', tone: 'blue', s: (l.activities ? l.activities.display_name : l.custom_activity || 'Steps') + (l.minutes ? ', ' + l.minutes + ' min' : '') + (l.steps ? ', ' + U.n0(l.steps) + ' steps' : '') }); });
    (f[2] || []).forEach(function (l) { items.push({ t: l.created_at, c: l.client_id, n: l.clients && l.clients.full_name, ic: 'scale', tone: 'gold', s: 'Weigh-in ' + U.n1(l.weight_kg) + ' kg' }); });
    items.sort(function (a, b) { return a.t < b.t ? 1 : -1; });
    var fe = $('feed'); if (!fe) return;
    fe.innerHTML = items.slice(0, 10).map(function (x) { return '<a class="it" href="#/clients/' + x.c + '"><span class="ic tone-' + x.tone + '">' + I(x.ic, 's') + '</span><div class="sp"><b>' + esc(x.n) + '</b><div class="sm mut">' + esc(x.s) + '</div></div><span class="xs dim">' + U.ago(x.t) + '</span></a>'; }).join('') || '<div class="empty sm">No logs yet</div>';
  }
  function kpi(ic, tone, v, k) { return '<div class="kpi"><span class="ic tone-' + tone + '">' + I(ic) + '</span><div><div class="v">' + esc(v) + '</div><div class="k">' + esc(k) + '</div></div></div>'; }
  A.kpi = kpi;
  function attnRow(r) {
    return '<div class="it">' + U.av(r.full_name) + '<div class="sp"><a href="#/clients/' + r.client_id + '"><b>' + esc(r.full_name) + '</b></a>' + (r.paused_today ? ' <span class="pill">Paused</span>' : '') +
      '<div class="row" style="margin-top:6px">' + flagPills(r.flags) + '</div></div><div class="row nw">' + waBtn(r) +
      '<button class="btn sm" data-review="' + r.client_id + '" title="Add note">' + I('note', 's') + '</button><a class="btn sm" href="#/clients/' + r.client_id + '">Open</a></div></div>';
  }

  /* ---------- Clients ---------- */
  var CF = { f: 'all', s: 'priority', d: -1, q: '' };
  async function viewClients() {
    var rows = await roster(true); nav();
    var cnt = { all: rows.length, attention: rows.filter(function (r) { return severity(r) >= 2; }).length, trial: rows.filter(function (r) { return r.enrolment_status === 'trial'; }).length, paused: rows.filter(function (r) { return r.enrolment_status === 'paused' || r.paused_today; }).length };
    $('main').innerHTML = '<div class="head"><h1>Clients</h1><span class="pill">' + rows.length + '</span><span class="sp"></span></div>' +
      '<div class="card" style="padding:0"><div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line)"><div class="seg" id="cf">' +
      [['all', 'All'], ['attention', 'Needs attention'], ['trial', 'Trial'], ['paused', 'Paused']].map(function (x) { return '<button data-f="' + x[0] + '" class="' + (CF.f === x[0] ? 'on' : '') + '">' + x[1] + ' <span class="dim">' + cnt[x[0]] + '</span></button>'; }).join('') +
      '</div><span class="sp"></span><label class="search" style="max-width:260px;height:36px">' + I('search', 's') + '<input id="cq" placeholder="Filter by name" value="' + esc(CF.q) + '"></label></div><div class="tw" id="ct"></div></div>';
    function draw() {
      var L = rows.filter(function (r) {
        if (CF.q && r.full_name.toLowerCase().indexOf(CF.q.toLowerCase()) < 0) return false;
        if (CF.f === 'attention') return severity(r) >= 2; if (CF.f === 'trial') return r.enrolment_status === 'trial'; if (CF.f === 'paused') return r.enrolment_status === 'paused' || r.paused_today; return true;
      });
      var key = { priority: function (r) { return severity(r) * 1000 + r.priority; }, name: function (r) { return r.full_name; }, event: function (r) { return r.days_to_event == null ? 1e9 : r.days_to_event; }, rate: function (r) { return r.weekly_rate_kg == null ? 99 : r.weekly_rate_kg; }, adh: function (r) { return r.adherence_7d == null ? -1 : r.adherence_7d; }, streak: function (r) { return r.streak; }, log: function (r) { return r.last_log_on || ''; } }[CF.s];
      L.sort(function (a, b) { var x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * CF.d; });
      function th(k, l, cls) { return '<th class="sortable ' + (cls || '') + '" data-s="' + k + '">' + l + (CF.s === k ? (CF.d > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }
      $('ct').innerHTML = L.length ? '<table><thead><tr>' + th('name', 'Client') + '<th>Weight journey</th>' + th('rate', 'kg / week', 'r') + th('adh', 'On plan', 'r') + th('streak', 'Streak', 'r') + th('event', 'Event', 'r') + '<th>Plan</th>' + th('log', 'Last log') + th('priority', 'Status') + '</tr></thead><tbody>' +
        L.map(function (r) {
          return '<tr class="click" data-go="#/clients/' + r.client_id + '"><td><div class="row nw">' + U.av(r.full_name) + '<div><b>' + esc(r.full_name) + '</b><div class="xs dim">' + esc(r.program) + ' · ' + EN_ST[r.enrolment_status] + '</div></div></div></td>' +
            '<td style="min-width:170px">' + U.journey(r.first_weight, r.latest_weight, r.goal_weight) + '</td><td class="r">' + rate(r.weekly_rate_kg) + '</td>' +
            '<td class="r">' + (r.adherence_7d == null ? '<span class="dim">—</span>' : '<b>' + r.adherence_7d + '%</b>') + '</td><td class="r">' + (r.streak ? '<span class="row nw" style="justify-content:flex-end;gap:4px;color:var(--gold-d)">' + I('flame', 's') + '<b>' + r.streak + '</b></span>' : '<span class="dim">0</span>') + '</td>' +
            '<td class="r">' + (r.days_to_event == null ? '<span class="dim">—</span>' : '<b>' + r.days_to_event + '</b> <span class="xs dim">d</span>') + '</td><td>' + planPill(r.plan_status) + '</td>' +
            '<td class="sm">' + U.ago(r.last_log_on) + '</td><td>' + (r.flags && r.flags.length ? flagPills(r.flags, 2) : '<span class="pill pri"><span class="dot"></span>On track</span>') + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">' + I('users', 'l') + (rows.length ? 'No clients match' : 'No clients yet') + (rows.length ? '' : '<a class="btn pri" href="#/new-client">' + I('plus', 's') + 'Add client</a>') + '</div>';
      on('[data-go]', 'click', function (el) { go(el.dataset.go); }, $('ct'));
      on('[data-s]', 'click', function (el) { if (CF.s === el.dataset.s) CF.d = -CF.d; else { CF.s = el.dataset.s; CF.d = el.dataset.s === 'name' || el.dataset.s === 'event' ? 1 : -1; } draw(); }, $('ct'));
    }
    on('[data-f]', 'click', function (b) { CF.f = b.dataset.f; [].forEach.call($('cf').children, function (x) { x.classList.toggle('on', x === b); }); draw(); });
    $('cq').addEventListener('input', function () { CF.q = this.value; draw(); });
    draw();
  }

  /* ---------- Add client (wizard) ---------- */
  function viewNewClient() {
    var core = S.notices.find(function (n) { return n.purpose === 'coaching_core'; });
    var steps = ['Consent', 'Details', 'Body & goal', 'Lifestyle', 'Food', 'Exercise'];
    var inch = ['Chest', 'Waist', 'Hips', 'Thighs', 'Arms'];
    var P = [
      '<div class="card"><div class="card-h"><h2>Coaching consent</h2><span class="pill">Version ' + esc(core ? core.version : '—') + '</span></div>' +
      '<div style="max-height:260px;overflow:auto;background:var(--hover);border-radius:10px;padding:14px;white-space:pre-wrap;font-size:13px">' + esc(core ? core.body : '') + '</div>' +
      '<div class="grid g2" style="margin-top:14px"><label class="f">Signed form reference<input id="ncEv" required minlength="4"></label>' +
      '<label class="row nw" style="margin-top:22px;font-weight:600"><input id="ncOk" type="checkbox" required> Signed by the client, aged 18 or over</label></div></div>',
      '<div class="card"><div class="grid g3"><label class="f">Full name<input id="ncName" required></label><label class="f">Phone<input id="ncPhone" inputmode="tel" pattern="[0-9+ -]{8,16}"></label><label class="f">WhatsApp<input id="ncWa" inputmode="tel" pattern="[0-9+ -]{8,16}"></label>' +
      '<label class="f">Email<input id="ncEmail" type="email"></label><label class="f">State<input id="ncState"></label><label class="f">Programme<select id="ncProg">' + U.opt(S.programs.map(function (p) { return [p.id, p.name]; })) + '</select></label>' +
      '<label class="f">Status<select id="ncStatus">' + U.opt([['trial', 'Trial'], ['active', 'Active']]) + '</select></label><label class="f">Start date<input id="ncStart" type="date" value="' + U.istToday() + '" required></label>' +
      '<label class="f">Event date<input id="ncEvent" type="date"></label><label class="f">Final fitting<input id="ncFit" type="date"></label></div></div>',
      '<div class="card"><div class="grid g4"><label class="f">Age<input id="ncAge" type="number" min="18" max="100" required></label>' +
      '<label class="f">Sex at birth<select id="ncSex" required><option value=""></option>' + U.opt([['female', 'Female'], ['male', 'Male']]) + '</select></label>' +
      '<label class="f">Height (cm)<input id="ncH" type="number" step="0.1" min="120" max="230" required></label><label class="f">Weight (kg)<input id="ncW" type="number" step="0.1" min="30" max="250" required></label>' +
      '<label class="f">Goal weight (kg)<input id="ncGoalW" type="number" step="0.1" min="30" max="250"></label></div>' +
      '<h3 style="margin:18px 0 10px">Measurements (inches)</h3><div class="grid g4">' + inch.map(function (k) { return '<label class="f">' + k + '<input id="ncM' + k + '" type="number" step="0.1" min="5" max="80"></label>'; }).join('') + '</div></div>',
      '<div class="card"><div class="grid g3"><label class="f">Activity level<select id="ncAct" required><option value=""></option>' + U.opt([['sedentary', 'Sedentary'], ['moderate', 'Moderately active'], ['heavy', 'Highly active']]) + '</select></label>' +
      '<label class="f">Occupation and hours<input id="ncOcc"></label><label class="f">Motivation (1–10)<input id="ncMot" type="number" min="1" max="10"></label>' +
      '<label class="f">Stress<select id="ncStress"><option value=""></option>' + U.opt([['low', 'Low'], ['moderate', 'Moderate'], ['high', 'High'], ['very_high', 'Very high']]) + '</select></label>' +
      '<label class="f">Water (L/day)<input id="ncWater" type="number" step="0.1" min="0" max="10"></label><label class="f">Sleep (h)<input id="ncSleep" type="number" step="0.5" min="0" max="24"></label>' +
      '<label class="f">Alcohol<input id="ncAlc"></label><label class="f">Smoking<input id="ncSmoke"></label><label class="f">Long-term goal<input id="ncGoal"></label></div>' +
      '<label class="f" style="margin-top:12px">Weight history<textarea id="ncHist"></textarea></label></div>',
      '<div class="card"><div class="grid g3"><label class="f">Food preference<select id="ncDiet" required><option value=""></option>' + U.opt(DIET) + '</select></label><label class="f">Meals per day<input id="ncMeals" type="number" min="1" max="10"></label><label class="f">Previous diets<input id="ncPrev"></label></div>' +
      '<div class="grid g2" style="margin-top:12px"><label class="f">Favourite foods<textarea id="ncFav"></textarea></label><label class="f">Least favourite foods<textarea id="ncLeast"></textarea></label></div>' +
      '<h3 style="margin:18px 0 10px">Current routine</h3><div class="grid g3">' + SLOTS.slice(0, 7).map(function (s) { return '<label class="f">' + s[1] + '<input data-routine="' + s[0] + '"></label>'; }).join('') + '</div></div>',
      '<div class="card"><div class="grid g3"><label class="f">Exercises now<select id="ncEx"><option value=""></option>' + U.opt([['true', 'Yes'], ['false', 'No']]) + '</select></label><label class="f">Days per week<input id="ncExDays" type="number" min="0" max="7"></label><label class="f">Where<input id="ncExWhere"></label>' +
      '<label class="f">Preferred time<input id="ncExTime"></label><label class="f">Weight-training experience<input id="ncExExp"></label><label class="f">Supplements<input id="ncSupp"></label></div></div>'
    ];
    $('main').innerHTML = '<div class="head"><div><a class="sm dim" href="#/clients">Clients</a><h1>Add client</h1></div></div>' +
      '<div class="steps" id="ncSteps">' + steps.map(function (s, i) { return '<button type="button" data-st="' + i + '"><span class="n">' + (i + 1) + '</span>' + s + '</button>'; }).join('') + '</div>' +
      '<form id="nc" novalidate>' + P.map(function (p, i) { return '<div data-p="' + i + '" class="hidden">' + p + '</div>'; }).join('') +
      '<div class="row" style="margin-top:16px"><button type="button" class="btn" id="ncBack">' + I('chevl', 's') + 'Back</button><span class="sp"></span><button type="button" class="btn pri" id="ncNext">Continue' + I('chevr', 's') + '</button><button type="submit" class="btn pri hidden" id="ncSave">' + I('check', 's') + 'Save client</button></div></form>';
    var cur = 0, done = {};
    function show(i) {
      cur = i; [].forEach.call(document.querySelectorAll('[data-p]'), function (p) { p.classList.toggle('hidden', +p.dataset.p !== i); });
      [].forEach.call(document.querySelectorAll('[data-st]'), function (b) { var k = +b.dataset.st; b.className = (k === i ? 'on' : '') + (done[k] ? ' done' : ''); b.querySelector('.n').innerHTML = done[k] && k !== i ? I('check', 's') : k + 1; });
      $('ncBack').style.visibility = i ? 'visible' : 'hidden'; $('ncNext').classList.toggle('hidden', i === steps.length - 1); $('ncSave').classList.toggle('hidden', i !== steps.length - 1);
      var f = document.querySelector('[data-p="' + i + '"] input,[data-p="' + i + '"] select'); if (f) f.focus();
    }
    function valid(i) {
      var bad = [].find.call(document.querySelectorAll('[data-p="' + i + '"] input,[data-p="' + i + '"] select,[data-p="' + i + '"] textarea'), function (el) { return !el.checkValidity(); });
      if (bad) { show(i); bad.reportValidity(); return false; } done[i] = true; return true;
    }
    $('ncNext').onclick = function () { if (valid(cur)) show(cur + 1); };
    $('ncBack').onclick = function () { show(cur - 1); };
    on('[data-st]', 'click', function (b) { var t = +b.dataset.st; for (var k = 0; k < t; k++) if (!valid(k)) return; show(t); });
    $('nc').addEventListener('submit', async function (e) {
      e.preventDefault(); for (var k = 0; k < steps.length; k++) if (!valid(k)) return;
      var b = $('ncSave'); b.disabled = true; try { await saveNewClient(core); } finally { b.disabled = false; }
    });
    show(0);
  }
  async function saveNewClient(core) {
    if (!core) return fail({ message: 'No consent notice is published.' });
    var val = U.val, num = U.num;
    var cl = await q(sb.from('clients').insert({ full_name: val('ncName'), phone: val('ncPhone'), whatsapp: val('ncWa'), email: val('ncEmail'), created_by: S.me.id }).select().single());
    if (!cl) return;
    if (!(await q(sb.from('enrolments').insert({ client_id: cl.id, program_id: val('ncProg'), coach_id: S.me.id, status: val('ncStatus'), start_date: val('ncStart'), event_date: val('ncEvent'), outfit_fitting_date: val('ncFit'), goal_weight_kg: num('ncGoalW') })))) return;
    if (!(await q(sb.from('consents').insert({ client_id: cl.id, notice_id: core.id, purpose: 'coaching_core', method: 'signed_form_recorded_by_staff', evidence_ref: val('ncEv') })))) return;
    var routine = {}; [].forEach.call(document.querySelectorAll('[data-routine]'), function (el) { if (el.value.trim()) routine[el.dataset.routine] = el.value.trim(); });
    var intake = {
      client_id: cl.id, age_years: num('ncAge'), sex: val('ncSex'), height_cm: num('ncH'), weight_kg: num('ncW'), state: val('ncState'),
      preferred_start: val('ncStart'), weight_history: val('ncHist'), occupation: val('ncOcc'), activity_level: val('ncAct'), long_term_goal: val('ncGoal'),
      motivation_score: num('ncMot'), stress_level: val('ncStress'), water_l: num('ncWater'), sleep_h: num('ncSleep'), alcohol: val('ncAlc'), smoking: val('ncSmoke'),
      diet_pref: val('ncDiet'), favourite_foods: val('ncFav'), least_favourite_foods: val('ncLeast'), meals_per_day: num('ncMeals'), previous_diets: val('ncPrev'),
      current_routine: routine, exercises_now: val('ncEx') == null ? null : val('ncEx') === 'true',
      exercise: { days_per_week: num('ncExDays'), place: val('ncExWhere'), time: val('ncExTime'), weight_training: val('ncExExp') }, supplements: { using: val('ncSupp') }
    };
    if (!(await q(sb.from('client_intake').insert(intake)))) return;
    var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
    await q(sb.from('measurements').insert({ client_id: cl.id, measured_on: val('ncStart') || U.istToday(), weight_kg: num('ncW'), chest_cm: cm('ncMChest'), waist_cm: cm('ncMWaist'), hips_cm: cm('ncMHips'), thighs_cm: cm('ncMThighs'), arms_cm: cm('ncMArms'), note: 'Intake' }));
    S.roster = null; U.toast('Client added');
    go('#/clients/' + cl.id + '/profile');
  }

  /* ---------- shared drawers ---------- */
  A.reviewDrawer = function (cid, name, done) {
    U.open(U.dhead('Note for ' + name) + '<label class="f">Type<select id="rvK">' + U.opt([['routine_weekly', 'Weekly review'], ['check_in_call', 'Check-in call'], ['triage', 'Follow-up'], ['note', 'Note']]) + '</select></label>' +
      '<label class="f">Note<textarea id="rvS" rows="6" required></textarea></label><div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="rvGo">Save</button></div>', {}, function () {
      $('rvGo').onclick = async function () {
        if (!U.val('rvS')) return $('rvS').reportValidity();
        if (await q(sb.from('reviews').insert({ client_id: cid, coach_id: S.me.id, kind: U.val('rvK'), summary: U.val('rvS') }))) { U.close(); U.toast('Saved'); S.roster = null; if (done) done(); }
      };
    });
  };

  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') S.me = null; });
  A.start = start;
  document.addEventListener('DOMContentLoaded', function () { start(); });
})();
