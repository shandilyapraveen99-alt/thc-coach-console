/* Coach Console — client of the THC engine. All rules are enforced again in the database. */
(function () {
  'use strict';
  var C = window.THC_CONFIG, E = window.Engine;
  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
  var S = { me: null, programs: [], sources: {}, activities: [], notices: [] };

  /* ---------------- helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(v) { return v == null ? '' : String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n1(v) { return v == null || isNaN(v) ? '—' : (Math.round(v * 10) / 10).toString(); }
  function n0(v) { return v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-IN'); }
  function dt(d) { if (!d) return '—'; var x = new Date(d); return x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function dtt(d) { if (!d) return '—'; var x = new Date(d); return x.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function istToday() { var d = new Date(Date.now() + 330 * 60000); return d.toISOString().slice(0, 10); }
  function addDays(iso, k) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
  function monday(iso) { var d = new Date(iso + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7; return addDays(iso, -w); }
  function toast(msg, bad) { var t = $('toast'); t.textContent = msg; t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 6000 : 2600); }
  function fail(e) { var m = (e && (e.message || e.error_description)) || 'Something went wrong'; toast(m, true); console.error(e); return null; }
  async function q(p) { var r = await p; if (r.error) { fail(r.error); return null; } return r.data == null ? true : r.data; }
  function val(id) { var el = $(id); if (!el) return null; if (el.type === 'checkbox') return el.checked; var v = el.value.trim(); return v === '' ? null : v; }
  function num(id) { var v = val(id); return v == null ? null : Number(v); }
  function srcLink(id) { var s = S.sources[id]; return s ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.citation) + '">' + esc(s.title) + '</a>' : esc(id); }
  function opt(list, sel) { return list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join(''); }
  function modal(html, onOpen) { $('modalBody').innerHTML = html; $('modal').classList.remove('hidden'); if (onOpen) onOpen($('modalBody')); }
  function closeModal() { $('modal').classList.add('hidden'); $('modalBody').innerHTML = ''; }
  $('modal').addEventListener('click', function (e) { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  var SLOTS = [['on_waking', 'On waking'], ['breakfast', 'Breakfast'], ['mid_morning', 'Mid-morning'], ['lunch', 'Lunch'], ['evening_snack', 'Evening snack'], ['dinner', 'Dinner'], ['before_bed', 'Before bed'], ['pre_workout', 'Pre-workout'], ['post_workout', 'Post-workout']];
  var SLOT = {}; SLOTS.forEach(function (s) { SLOT[s[0]] = s[1]; });
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var FLAG = {
    consent_missing: ['Consent missing', 'bad'], safety_screen_missing: ['Safety screen missing', 'bad'], clearance_required: ['Medical clearance needed', 'bad'],
    rapid_loss: ['Losing > 1 kg/week', 'bad'], weight_rising: ['Weight rising', 'warn'], no_logs_48h: ['No logs 48 h', 'warn'], low_energy: ['Low energy', 'warn'],
    review_due: ['Weekly review due', 'info'], no_published_plan: ['No plan this week', 'info'], weigh_in_due: ['Weigh-in due', 'info'], event_within_14d: ['Event ≤ 14 days', 'info']
  };
  function flags(arr) { return (arr || []).map(function (f) { var d = FLAG[f] || [f, '']; return '<span class="chip ' + d[1] + '">' + esc(d[0]) + '</span>'; }).join('') || '<span class="chip ok">On track</span>'; }
  var DIET = [['veg', 'Vegetarian'], ['egg', 'Eggetarian'], ['nonveg', 'Non-vegetarian'], ['vegan', 'Vegan'], ['jain', 'Jain'], ['halal', 'Halal']];
  var DIET_BLOCK = { veg: ['meat', 'fish', 'egg', 'pork'], egg: ['meat', 'fish', 'pork'], nonveg: [], vegan: ['meat', 'fish', 'egg', 'dairy', 'honey', 'pork'], jain: ['meat', 'fish', 'egg', 'root', 'fungi', 'honey', 'pork'], halal: ['pork', 'alcohol'] };
  function dietConflicts(diet, tags) { var b = DIET_BLOCK[diet] || []; return (tags || []).filter(function (t) { return b.indexOf(t) >= 0; }); }

  /* ---------------- auth ---------------- */
  $('env').textContent = C.environment;
  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault(); $('loginMsg').textContent = '';
    var r = await sb.auth.signInWithPassword({ email: $('lEmail').value.trim(), password: $('lPass').value });
    if (r.error) { $('loginMsg').textContent = r.error.message; return; }
    start();
  });
  $('logout').addEventListener('click', async function () { await sb.auth.signOut(); location.hash = ''; location.reload(); });

  async function start() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) { $('login').classList.remove('hidden'); $('shell').classList.add('hidden'); return; }
    var p = await q(sb.from('profiles').select('*').eq('id', s.user.id).single());
    if (!p || ['coach', 'admin'].indexOf(p.role) < 0 || !p.active) {
      await sb.auth.signOut();
      $('login').classList.remove('hidden'); $('loginMsg').textContent = 'This console is for coaches and administrators. Ask an administrator to grant access.';
      return;
    }
    S.me = p;
    var res = await Promise.all([
      q(sb.from('programs').select('*').eq('active', true).order('name')),
      q(sb.from('sources').select('*')),
      q(sb.from('activities').select('*').eq('active', true).order('sort')),
      q(sb.from('consent_notices').select('*').order('published_at', { ascending: false }))
    ]);
    S.programs = res[0] || []; (res[1] || []).forEach(function (x) { S.sources[x.id] = x; }); S.activities = res[2] || []; S.notices = res[3] || [];
    $('meName').textContent = p.full_name || p.email; $('meRole').textContent = p.role === 'admin' ? 'Administrator' : 'Coach';
    $('navAdmin').classList.toggle('hidden', p.role !== 'admin');
    $('login').classList.add('hidden'); $('shell').classList.remove('hidden');
    route();
  }
  window.addEventListener('hashchange', function () { if (S.me) route(); });

  function route() {
    var h = location.hash.replace(/^#\/?/, '').split('/');
    [].forEach.call(document.querySelectorAll('[data-nav]'), function (a) { a.classList.toggle('on', a.dataset.nav === (h[0] || 'today')); });
    var m = $('main'); m.innerHTML = '<div class="empty">Loading…</div>';
    var v = h[0] || 'today';
    if (v === 'today') return viewToday(true);
    if (v === 'clients' && h[1]) return viewClient(h[1], h[2] || 'overview');
    if (v === 'clients') return viewToday(false);
    if (v === 'new-client') return viewNewClient();
    if (v === 'recipes' && h[1]) return viewRecipe(h[1]);
    if (v === 'recipes') return viewRecipes();
    if (v === 'activities') return viewActivities();
    if (v === 'sources') return viewSources();
    if (v === 'admin' && S.me.role === 'admin') return viewAdmin(h[1] || 'users');
    m.innerHTML = '<div class="empty">Not found.</div>';
  }

  /* ---------------- Today / Clients ---------------- */
  async function viewToday(attentionOnly) {
    var rows = await q(sb.rpc('coach_dashboard')); if (!rows) return;
    var urgent = rows.filter(function (r) { return r.flags.some(function (f) { return FLAG[f] && FLAG[f][1] === 'bad'; }); });
    var warn = rows.filter(function (r) { return r.flags.some(function (f) { return FLAG[f] && FLAG[f][1] === 'warn'; }); });
    var due = rows.filter(function (r) { return r.flags.indexOf('review_due') >= 0; });
    var list = attentionOnly ? rows.filter(function (r) { return r.priority > 0; }) : rows;
    $('main').innerHTML =
      '<div class="head"><div><h1>' + (attentionOnly ? 'Today' : 'All clients') + '</h1><small>' + (attentionOnly ? 'Clients who need attention, most urgent first. Every active client still needs a weekly routine review.' : 'Every active client, with routine status.') + '</small></div><span class="sp"></span><a class="btn primary" href="#/new-client">Add client</a></div>' +
      '<div class="grid g4" style="margin-bottom:14px">' +
      stat('Active clients', rows.length, 'trial, active or paused') + stat('Urgent', urgent.length, 'safety, consent or rapid loss') +
      stat('Check soon', warn.length, 'no logs, low energy, weight rising') + stat('Reviews due', due.length, 'no routine review in 7 days') + '</div>' +
      '<div class="card tw">' + (list.length ? '<table><thead><tr><th>Client</th><th>Programme</th><th class="num">Days to event</th><th class="num">Weight</th><th class="num">Trend kg/wk</th><th class="num">Logs 7 d</th><th>Last review</th><th>Status</th></tr></thead><tbody>' +
        list.map(function (r) {
          return '<tr class="click" data-go="#/clients/' + r.client_id + '"><td><b>' + esc(r.full_name) + '</b><br><small>' + esc(r.enrolment_status) + (r.paused_today ? ' · paused' : '') + '</small></td><td>' + esc(r.program) + '</td>' +
            '<td class="num">' + (r.days_to_event == null ? '—' : r.days_to_event) + '</td><td class="num">' + n1(r.latest_weight) + '</td><td class="num">' + (r.weekly_rate_kg == null ? '—' : (r.weekly_rate_kg > 0 ? '+' : '') + r.weekly_rate_kg) + '</td>' +
            '<td class="num">' + r.meal_logs_7d + ' / ' + r.movement_logs_7d + ' / ' + r.checkins_7d + '</td><td>' + (r.last_review_at ? dt(r.last_review_at) : '<span class="chip info">None</span>') + '</td><td>' + flags(r.flags) + '</td></tr>';
        }).join('') + '</tbody></table><p class="fine" style="margin-top:8px">Logs 7 d = meals / movement / check-ins. Trend uses weigh-ins at least 14 days apart. Rapid-loss threshold 1 kg/week (' + srcLink('NHLBI_1998') + ').</p>'
        : '<div class="empty">' + (attentionOnly ? 'Nothing urgent. Open “Clients” for routine reviews.' : 'No active clients yet.') + '</div>') + '</div>';
    bindGo();
  }
  function stat(k, v, s) { return '<div class="stat"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div><div class="s">' + esc(s) + '</div></div>'; }
  function bindGo() { [].forEach.call(document.querySelectorAll('[data-go]'), function (el) { el.addEventListener('click', function () { location.hash = el.dataset.go; }); }); }

  /* ---------------- New client ---------------- */
  function viewNewClient() {
    var core = S.notices.find(function (n) { return n.purpose === 'coaching_core'; });
    $('main').innerHTML = '<div class="head"><div><h1>Add client</h1><small>Enter details from the signed Client Info Sheet. Consent is recorded first.</small></div></div>' +
      '<form id="nc" class="card">' +
      '<fieldset><legend>Consent (required)</legend>' +
      '<div class="note warn">Notice version ' + esc(core ? core.version : '—') + '. ' + (core && /DRAFT/.test(core.version) ? 'This notice is a draft pending legal review — use synthetic test data only.' : '') + '</div>' +
      '<details><summary>Read the notice the client signed</summary><pre style="white-space:pre-wrap;font-size:12.5px;margin-top:8px">' + esc(core ? core.body : '') + '</pre></details>' +
      '<div class="grid g2" style="margin-top:10px"><label>Evidence reference (signed form ID or file name)<input id="ncEv" required minlength="4"></label>' +
      '<label class="row" style="flex-direction:row;align-items:center;margin-top:18px"><input id="ncOk" type="checkbox" required> I confirm the client signed this notice and is 18 or older.</label></div></fieldset>' +
      '<fieldset><legend>01 Client details</legend><div class="grid g3">' +
      '<label>Full name<input id="ncName" required></label><label>Phone<input id="ncPhone" inputmode="tel"></label><label>WhatsApp<input id="ncWa" inputmode="tel"></label>' +
      '<label>Email<input id="ncEmail" type="email"></label><label>Age<input id="ncAge" type="number" min="18" max="100" required></label>' +
      '<label>Sex at birth (used for energy equations)<select id="ncSex" required><option value=""></option>' + opt([['female', 'Female'], ['male', 'Male']]) + '</select></label>' +
      '<label>Height (cm)<input id="ncH" type="number" step="0.1" min="120" max="230" required></label><label>Weight (kg)<input id="ncW" type="number" step="0.1" min="30" max="250" required></label>' +
      '<label>State<input id="ncState"></label></div></fieldset>' +
      '<fieldset><legend>02 Programme and timeline</legend><div class="grid g3">' +
      '<label>Programme<select id="ncProg">' + opt(S.programs.map(function (p) { return [p.id, p.name]; })) + '</select></label>' +
      '<label>Status<select id="ncStatus">' + opt([['trial', 'Trial'], ['active', 'Active']]) + '</select></label>' +
      '<label>Start date<input id="ncStart" type="date" value="' + istToday() + '"></label>' +
      '<label>Wedding / event date<input id="ncEvent" type="date"></label><label>Final outfit fitting<input id="ncFit" type="date"></label></div></fieldset>' +
      '<fieldset><legend>03 Body measurements (inches, as on the form)</legend><div class="grid g4">' +
      ['Chest', 'Waist', 'Hips', 'Thighs', 'Arms'].map(function (k) { return '<label>' + k + '<input id="ncM' + k + '" type="number" step="0.1" min="5" max="80"></label>'; }).join('') + '</div></fieldset>' +
      '<fieldset><legend>04 Lifestyle</legend><div class="grid g3">' +
      '<label>Activity level<select id="ncAct" required><option value=""></option>' + opt([['sedentary', 'Sedentary / not active'], ['moderate', 'Moderately active'], ['heavy', 'Highly active']]) + '</select></label>' +
      '<label>Occupation and hours<input id="ncOcc"></label><label>Motivation (1–10)<input id="ncMot" type="number" min="1" max="10"></label>' +
      '<label>Stress<select id="ncStress"><option value=""></option>' + opt([['low', 'Low'], ['moderate', 'Moderate'], ['high', 'High'], ['very_high', 'Very high']]) + '</select></label>' +
      '<label>Water (litres/day)<input id="ncWater" type="number" step="0.1"></label><label>Sleep (hours)<input id="ncSleep" type="number" step="0.5"></label>' +
      '<label>Alcohol<input id="ncAlc"></label><label>Smoking<input id="ncSmoke"></label><label>Long-term goal<input id="ncGoal"></label></div>' +
      '<label style="margin-top:8px">Weight history<textarea id="ncHist"></textarea></label></fieldset>' +
      '<fieldset><legend>05 Food</legend><div class="grid g3">' +
      '<label>Food preference<select id="ncDiet" required><option value=""></option>' + opt(DIET) + '</select></label><label>Meals per day<input id="ncMeals" type="number" min="1" max="10"></label><label>Previous diets<input id="ncPrev"></label></div>' +
      '<div class="grid g2" style="margin-top:8px"><label>Favourite foods<textarea id="ncFav"></textarea></label><label>Least favourite foods<textarea id="ncLeast"></textarea></label></div>' +
      '<div class="grid g3" style="margin-top:8px">' + SLOTS.map(function (s) { return '<label>' + s[1] + '<input data-routine="' + s[0] + '"></label>'; }).join('') + '</div></fieldset>' +
      '<fieldset><legend>06–07 Exercise and supplements</legend><div class="grid g3">' +
      '<label>Exercises now?<select id="ncEx"><option value=""></option>' + opt([['true', 'Yes'], ['false', 'No']]) + '</select></label><label>Days per week<input id="ncExDays" type="number" min="0" max="7"></label><label>Where<input id="ncExWhere"></label>' +
      '<label>Preferred time<input id="ncExTime"></label><label>Weight-training experience<input id="ncExExp"></label><label>Supplements in use<input id="ncSupp"></label></div></fieldset>' +
      '<p class="fine">Sections 08–09 (cycle health, conditions, medicines, injuries, allergies) need separate consent. Record them from the client\'s Safety tab after saving.</p>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary" type="submit">Save client</button><span id="ncMsg" class="msg"></span></div></form>';

    $('nc').addEventListener('submit', async function (e) {
      e.preventDefault(); var b = e.submitter; b.disabled = true;
      try { await saveNewClient(core); } finally { b.disabled = false; }
    });
  }
  async function saveNewClient(core) {
    if (!core) return fail({ message: 'No consent notice is published. Ask an administrator.' });
    var cl = await q(sb.from('clients').insert({ full_name: val('ncName'), phone: val('ncPhone'), whatsapp: val('ncWa'), email: val('ncEmail'), created_by: S.me.id }).select().single());
    if (!cl) return;
    var steps = [
      sb.from('enrolments').insert({ client_id: cl.id, program_id: val('ncProg'), coach_id: S.me.id, status: val('ncStatus'), start_date: val('ncStart'), event_date: val('ncEvent'), outfit_fitting_date: val('ncFit') })
    ];
    for (var i = 0; i < steps.length; i++) { if (!(await q(steps[i]))) return; }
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
    var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 2.54 * 10) / 10; };
    await q(sb.from('measurements').insert({ client_id: cl.id, measured_on: val('ncStart') || istToday(), weight_kg: num('ncW'), chest_cm: cm('ncMChest'), waist_cm: cm('ncMWaist'), hips_cm: cm('ncMHips'), thighs_cm: cm('ncMThighs'), arms_cm: cm('ncMArms'), note: 'Intake' }));
    toast('Client saved. Complete the safety screen next.');
    location.hash = '#/clients/' + cl.id + '/safety';
  }

  /* ---------------- Client detail ---------------- */
  var TABS = [['overview', 'Overview'], ['safety', 'Safety & consent'], ['intake', 'Intake'], ['targets', 'Targets'], ['plans', 'Plans'], ['logs', 'Logs'], ['measure', 'Measurements'], ['reviews', 'Reviews & pauses']];
  async function viewClient(id, tab) {
    var r = await Promise.all([
      q(sb.from('clients').select('*').eq('id', id).single()),
      q(sb.from('enrolments').select('*, programs(name, event_label)').eq('client_id', id).order('created_at', { ascending: false })),
      sb.from('client_intake').select('*').eq('client_id', id).maybeSingle()
    ]);
    var cl = r[0]; if (!cl) return; var en = (r[1] || [])[0]; var intake = r[2].data;
    var ctx = { id: id, cl: cl, en: en, intake: intake };
    $('main').innerHTML = '<div class="head"><div><small><a href="#/clients">Clients</a></small><h1>' + esc(cl.full_name) + '</h1><small>' +
      esc(en ? en.programs.name + ' · ' + en.status + (en.event_date ? ' · ' + (en.programs.event_label || 'Event') + ' ' + dt(en.event_date) : '') : 'Not enrolled') + '</small></div></div>' +
      '<nav class="tabs">' + TABS.map(function (t) { return '<a href="#/clients/' + id + '/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav><div id="tab"></div>';
    var f = { overview: tOverview, safety: tSafety, intake: tIntake, targets: tTargets, plans: tPlans, logs: tLogs, measure: tMeasure, reviews: tReviews }[tab] || tOverview;
    await f(ctx);
  }
  function profileFor(ctx, w) {
    var i = ctx.intake || {}; return { sex: i.sex, age: i.age_years, kg: w || i.weight_kg, cm: i.height_cm, activity: i.activity_level };
  }

  async function tOverview(ctx) {
    var r = await Promise.all([
      q(sb.rpc('coach_dashboard')),
      q(sb.from('measurements').select('measured_on, weight_kg, waist_cm').eq('client_id', ctx.id).order('measured_on')),
      q(sb.from('targets').select('*').eq('client_id', ctx.id).order('created_at', { ascending: false }).limit(1)),
      q(sb.from('meal_logs').select('eaten_at, slot, adherence, kcal_est, description, recipes(name)').eq('client_id', ctx.id).order('eaten_at', { ascending: false }).limit(8)),
      q(sb.from('movement_logs').select('performed_on, minutes, steps, kcal_gross_est, kcal_user, custom_activity, activities(display_name)').eq('client_id', ctx.id).order('performed_on', { ascending: false }).limit(8))
    ]);
    var d = (r[0] || []).find(function (x) { return x.client_id === ctx.id; }) || { flags: [] };
    var m = r[1] || [], t = (r[2] || [])[0];
    var bmi = E.bmi(d.latest_weight || (ctx.intake || {}).weight_kg, (ctx.intake || {}).height_cm);
    $('tab').innerHTML =
      '<div class="card"><h2>Status</h2>' + flags(d.flags) + '</div>' +
      '<div class="grid g4" style="margin-bottom:14px">' +
      stat('Weight', d.latest_weight ? n1(d.latest_weight) + ' kg' : '—', d.first_weight ? 'start ' + n1(d.first_weight) + ' kg' : '') +
      stat('Trend', d.weekly_rate_kg == null ? '—' : d.weekly_rate_kg + ' kg/wk', 'needs weigh-ins ≥ 14 days apart') +
      stat('BMI', bmi ? bmi.value : '—', bmi ? bmi.category + ' (Asian Indian cut-offs)' : '') +
      stat('Days to event', d.days_to_event == null ? '—' : d.days_to_event, ctx.en && ctx.en.event_date ? dt(ctx.en.event_date) : '') + '</div>' +
      '<div class="grid g2"><div class="card"><h2>Weight</h2>' + spark(m) + '</div>' +
      '<div class="card"><h2>Current targets</h2>' + (t ? '<dl class="kv"><dt>Energy</dt><dd>' + n0(t.kcal) + ' kcal/day</dd><dt>Protein</dt><dd>' + t.protein_g + ' g/day</dd><dt>Set</dt><dd>' + dt(t.created_at) + '</dd><dt>Basis</dt><dd>' + esc(t.basis.method || '') + '</dd></dl>' : '<p class="muted">No targets yet. <a href="#/clients/' + ctx.id + '/targets">Set targets</a></p>') + '</div></div>' +
      '<div class="grid g2"><div class="card"><h2>Recent meals</h2>' + ((r[3] || []).map(function (l) { return '<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:5px 0"><span>' + esc(SLOT[l.slot] || '') + ' · ' + esc(l.recipes ? l.recipes.name : (l.description || '')) + ' <span class="chip">' + esc(l.adherence.replace('_', ' ')) + '</span></span><small>' + dtt(l.eaten_at) + '</small></div>'; }).join('') || '<p class="muted">No meals logged.</p>') + '</div>' +
      '<div class="card"><h2>Recent movement</h2>' + ((r[4] || []).map(function (l) { return '<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:5px 0"><span>' + esc(l.activities ? l.activities.display_name : (l.custom_activity || 'Steps')) + (l.minutes ? ' · ' + l.minutes + ' min' : '') + (l.steps ? ' · ' + n0(l.steps) + ' steps' : '') + '</span><small>' + (l.kcal_user != null ? n0(l.kcal_user) + ' kcal (user)' : l.kcal_gross_est != null ? '≈' + n0(l.kcal_gross_est) + ' kcal' : '') + ' · ' + dt(l.performed_on) + '</small></div>'; }).join('') || '<p class="muted">No movement logged.</p>') + '</div></div>';
  }
  function spark(m) {
    var p = m.filter(function (x) { return x.weight_kg != null; }); if (p.length < 2) return '<p class="muted">Two or more weigh-ins needed.</p>';
    var W = 520, H = 120, pad = 22, xs = p.map(function (x) { return Date.parse(x.measured_on); }), ys = p.map(function (x) { return +x.weight_kg; });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys) - 0.5, y1 = Math.max.apply(0, ys) + 0.5;
    function X(v) { return pad + (W - 2 * pad) * (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)); } function Y(v) { return H - pad - (H - 2 * pad) * (v - y0) / (y1 - y0); }
    var path = p.map(function (x, i) { return (i ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(ys[i]).toFixed(1); }).join(' ');
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Weight over time"><path d="' + path + '" fill="none" stroke="#0E8F6E" stroke-width="2.2"/>' +
      p.map(function (x, i) { return '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(ys[i]).toFixed(1) + '" r="3.5" fill="#0E8F6E"><title>' + dt(x.measured_on) + ': ' + x.weight_kg + ' kg</title></circle>'; }).join('') +
      '<text x="' + pad + '" y="12" font-size="11" fill="#5C6B66">' + n1(y1 - 0.5) + ' kg</text><text x="' + pad + '" y="' + (H - 4) + '" font-size="11" fill="#5C6B66">' + n1(y0 + 0.5) + ' kg</text></svg>';
  }

  /* ---- Safety & consent ---- */
  async function tSafety(ctx) {
    var r = await Promise.all([
      sb.from('safety_screens').select('*').eq('client_id', ctx.id).maybeSingle(),
      q(sb.from('consents').select('*, consent_notices(version)').eq('client_id', ctx.id).order('granted_at', { ascending: false })),
      sb.from('client_health_disclosures').select('*').eq('client_id', ctx.id).maybeSingle()
    ]);
    var s = r[0].data, cons = r[1] || [], hd = r[2].data;
    var active = function (p) { return cons.some(function (c) { return c.purpose === p && !c.withdrawn_at; }); };
    var yn = function (id, v) { return '<select id="' + id + '" required><option value=""></option>' + opt([['false', 'No'], ['true', 'Yes']], v == null ? '' : String(v)) + '</select>'; };
    $('tab').innerHTML =
      '<div class="card"><h2>Safety screen</h2><p class="muted" style="margin-bottom:8px">Any “yes” means the plan cannot be published until a registered medical practitioner\'s written clearance is recorded. The app does not assess or interpret health information.</p>' +
      (s ? '<p>Status: ' + (s.clearance === 'required' ? '<span class="chip bad">Clearance required</span>' : s.clearance === 'cleared' ? '<span class="chip ok">Cleared ' + dt(s.cleared_at) + '</span>' : '<span class="chip ok">No flags</span>') + ' ' + s.flags.map(function (f) { return '<span class="chip warn">' + esc(f.replace(/_/g, ' ')) + '</span>'; }).join('') + '</p>' : '<div class="note warn">Not completed yet.</div>') +
      '<form id="ss"><div class="grid g2" style="margin-top:10px">' +
      '<label>Client confirmed 18 or older' + yn('ssAdult', s && s.confirmed_adult) + '</label>' +
      '<label>Pregnant, possibly pregnant or breastfeeding<select id="ssPreg" required><option value=""></option>' + opt([['no', 'No'], ['yes', 'Yes'], ['possibly', 'Possibly'], ['prefer_not_to_say', 'Prefer not to say']], s && s.pregnant_or_breastfeeding) + '</select></label>' +
      '<label>Any condition currently under a doctor\'s treatment' + yn('ssCond', s && s.condition_under_treatment) + '</label>' +
      '<label>Takes prescribed medication' + yn('ssMed', s && s.takes_prescribed_medication) + '</label>' +
      '<label>Current injury or pain' + yn('ssInj', s && s.current_injury_or_pain) + '</label>' +
      '<label>History of an eating disorder<select id="ssEd" required><option value=""></option>' + opt([['no', 'No'], ['yes', 'Yes'], ['prefer_not_to_say', 'Prefer not to say']], s && s.eating_disorder_history) + '</select></label>' +
      '<label>Surgery or hospital stay in the last 6 months' + yn('ssSurg', s && s.recent_surgery_or_hospitalisation) + '</label></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary">Save screen</button></div></form>' +
      (s && s.clearance === 'required' ? '<hr style="border:none;border-top:1px solid var(--line);margin:14px 0"><h3>Record medical clearance</h3><form id="clr" class="grid g2"><label>Document reference (who issued it, date, file ID)<input id="clrEv" required minlength="10" placeholder="e.g. Dr A. Sharma (Reg. no.), note dated 2 Dec 2026, file GLR-0012"></label><div class="row" style="align-items:flex-end"><button class="btn">Record clearance</button></div></form>' : '') + '</div>' +

      '<div class="card"><h2>Consents</h2><table><thead><tr><th>Purpose</th><th>Notice</th><th>Method</th><th>Evidence</th><th>Granted</th><th>Status</th><th></th></tr></thead><tbody>' +
      (cons.map(function (c) { return '<tr><td>' + esc(c.purpose.replace('_', ' ')) + '</td><td>' + esc(c.consent_notices ? c.consent_notices.version : '') + '</td><td>' + esc(c.method.replace(/_/g, ' ')) + '</td><td>' + esc(c.evidence_ref || '') + '</td><td>' + dtt(c.granted_at) + '</td><td>' + (c.withdrawn_at ? '<span class="chip bad">Withdrawn ' + dt(c.withdrawn_at) + '</span>' : '<span class="chip ok">Active</span>') + '</td><td>' + (c.withdrawn_at ? '' : '<button class="btn sm danger" data-wd="' + c.id + '">Record withdrawal</button>') + '</td></tr>'; }).join('') || '<tr><td colspan="7" class="muted">None</td></tr>') +
      '</tbody></table>' +
      (active('health_disclosure') ? '' : '<form id="hdc" class="grid g2" style="margin-top:12px"><label>Health-disclosure consent: signed form reference<input id="hdcEv" required minlength="4"></label><div class="row" style="align-items:flex-end"><button class="btn">Record health-disclosure consent</button></div></form>') + '</div>' +

      '<div class="card"><h2>Health disclosures (sections 08–09)</h2>' + (active('health_disclosure') ? healthForm(hd) : '<p class="muted">Needs the client\'s separate health-disclosure consent. Visible only to the client and the assigned coach.</p>') + '</div>';

    $('ss').addEventListener('submit', async function (e) {
      e.preventDefault();
      var b = function (id) { return val(id) === 'true'; };
      var row = { client_id: ctx.id, confirmed_adult: b('ssAdult'), pregnant_or_breastfeeding: val('ssPreg'), condition_under_treatment: b('ssCond'), takes_prescribed_medication: b('ssMed'), current_injury_or_pain: b('ssInj'), eating_disorder_history: val('ssEd'), recent_surgery_or_hospitalisation: b('ssSurg') };
      if (await q(sb.from('safety_screens').upsert(row, { onConflict: 'client_id' }))) { toast('Safety screen saved'); tSafety(ctx); }
    });
    if ($('clr')) $('clr').addEventListener('submit', async function (e) {
      e.preventDefault();
      if (await q(sb.from('safety_screens').update({ clearance: 'cleared', clearance_evidence: val('clrEv') }).eq('client_id', ctx.id))) { toast('Clearance recorded'); tSafety(ctx); }
    });
    if ($('hdc')) $('hdc').addEventListener('submit', async function (e) {
      e.preventDefault(); var n = S.notices.find(function (x) { return x.purpose === 'health_disclosure'; });
      if (await q(sb.from('consents').insert({ client_id: ctx.id, notice_id: n.id, purpose: 'health_disclosure', method: 'signed_form_recorded_by_staff', evidence_ref: val('hdcEv') }))) { toast('Consent recorded'); tSafety(ctx); }
    });
    [].forEach.call(document.querySelectorAll('[data-wd]'), function (b) {
      b.addEventListener('click', function () {
        modal('<h2>Record withdrawal of consent</h2><p>Only do this when the client has asked to withdraw. Withdrawal cannot be undone; a new consent would be needed.</p><ul style="margin:8px 0 8px 18px"><li>Health-disclosure consent: the health information is deleted immediately.</li><li>Coaching consent: enrolment ends, live plans are archived and an erasure request is opened for the administrator.</li></ul><div class="row"><button class="btn danger" id="wdYes">Record withdrawal</button><button class="btn" data-close>Cancel</button></div>', function () {
          $('wdYes').addEventListener('click', async function () { if (await q(sb.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', b.dataset.wd))) { closeModal(); toast('Withdrawal recorded'); viewClient(ctx.id, 'safety'); } });
        });
      });
    });
    if ($('hd')) $('hd').addEventListener('submit', async function (e) {
      e.preventDefault(); var row = { client_id: ctx.id, diagnosed: [].map.call(document.querySelectorAll('[data-dx]:checked'), function (x) { return x.value; }) };
      ['periods_regular', 'cycle_length_days', 'bleeding_days', 'flow', 'cycle_symptoms', 'painful_periods', 'diagnosed_other', 'current_condition', 'medication', 'doctor_restrictions', 'current_injury', 'injury_history', 'injury_recovered', 'food_allergies', 'lactose_intolerant', 'gluten_intolerant'].forEach(function (k) { row[k] = val('hd_' + k); });
      ['cycle_length_days', 'bleeding_days'].forEach(function (k) { row[k] = row[k] == null ? null : Number(row[k]); });
      if (await q(sb.from('client_health_disclosures').upsert(row, { onConflict: 'client_id' }))) toast('Saved');
    });
  }
  function healthForm(h) {
    h = h || {}; var t = function (k, l, ta) { return '<label>' + l + (ta ? '<textarea id="hd_' + k + '">' + esc(h[k]) + '</textarea>' : '<input id="hd_' + k + '" value="' + esc(h[k]) + '">') + '</label>'; };
    var dx = ['PCOS', 'Endometriosis', 'Thyroid condition', 'Anaemia', 'Other'];
    return '<div class="note">Recorded so the coach can keep the plan safe (e.g. avoid allergens) and know when to ask for medical clearance. Not interpreted by the app. The coach does not diagnose or treat.</div><form id="hd">' +
      '<div class="grid g3"><label>Periods usually regular<select id="hd_periods_regular"><option value=""></option>' + opt(['Yes', 'No', 'Not sure', 'I do not currently get periods'], h.periods_regular) + '</select></label>' +
      '<label>Average days between periods<input id="hd_cycle_length_days" type="number" min="10" max="120" value="' + esc(h.cycle_length_days) + '"></label><label>Typical bleeding days<input id="hd_bleeding_days" type="number" min="0" max="20" value="' + esc(h.bleeding_days) + '"></label>' +
      '<label>Usual flow<select id="hd_flow"><option value=""></option>' + opt(['Light', 'Moderate', 'Heavy', 'It changes', 'Not sure'], h.flow) + '</select></label>' +
      '<label>Painful periods affecting work, sleep or exercise<select id="hd_painful_periods"><option value=""></option>' + opt(['No', 'Sometimes', 'Often', 'Prefer to discuss'], h.painful_periods) + '</select></label></div>' +
      t('cycle_symptoms', 'Changes in hunger, cravings, bloating or mood around periods', true) +
      '<p style="margin:8px 0 4px;font-size:12.5px;font-weight:600;color:var(--muted)">Diagnosed with (as told by the client)</p><div class="row">' + dx.map(function (d) { return '<label class="row" style="flex-direction:row;font-weight:500"><input type="checkbox" data-dx value="' + d + '"' + ((h.diagnosed || []).indexOf(d) >= 0 ? ' checked' : '') + '> ' + d + '</label>'; }).join('') + '</div>' +
      '<div class="grid g2" style="margin-top:8px">' + t('diagnosed_other', 'Other (describe)') + t('current_condition', 'Current medical condition') + t('medication', 'Medication (name and dose, as told)') + t('doctor_restrictions', 'Dietary restrictions from their doctor') +
      t('current_injury', 'Current injury') + t('injury_history', 'Injury history') + t('injury_recovered', 'Fully recovered?') + t('food_allergies', 'Food allergies') + t('lactose_intolerant', 'Lactose intolerant') + t('gluten_intolerant', 'Gluten intolerant') + '</div>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary">Save</button></div></form>';
  }

  /* ---- Intake ---- */
  async function tIntake(ctx) {
    var i = ctx.intake;
    if (!i) { $('tab').innerHTML = '<div class="card empty">No intake recorded.</div>'; return; }
    var rows = [['Age', i.age_years], ['Sex at birth', i.sex], ['Height', i.height_cm + ' cm'], ['Weight at intake', i.weight_kg + ' kg'], ['State', i.state], ['Activity level', i.activity_level], ['Occupation', i.occupation], ['Motivation', i.motivation_score], ['Stress', i.stress_level], ['Water', i.water_l && i.water_l + ' L'], ['Sleep', i.sleep_h && i.sleep_h + ' h'], ['Alcohol', i.alcohol], ['Smoking', i.smoking], ['Food preference', (DIET.find(function (d) { return d[0] === i.diet_pref; }) || [, ''])[1]], ['Meals per day', i.meals_per_day], ['Favourite foods', i.favourite_foods], ['Least favourite', i.least_favourite_foods], ['Previous diets', i.previous_diets], ['Long-term goal', i.long_term_goal], ['Weight history', i.weight_history]];
    $('tab').innerHTML = '<div class="grid g2"><div class="card"><h2>Profile</h2><dl class="kv">' + rows.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + esc(r[1] == null ? '—' : r[1]) + '</dd>'; }).join('') + '</dl></div>' +
      '<div class="card"><h2>Current eating routine</h2><dl class="kv">' + (Object.keys(i.current_routine || {}).map(function (k) { return '<dt>' + esc(SLOT[k] || k) + '</dt><dd>' + esc(i.current_routine[k]) + '</dd>'; }).join('') || '<dd class="muted">Not given</dd>') + '</dl>' +
      '<h2 style="margin-top:14px">Exercise</h2><dl class="kv"><dt>Exercises now</dt><dd>' + (i.exercises_now == null ? '—' : i.exercises_now ? 'Yes' : 'No') + '</dd>' + Object.keys(i.exercise || {}).map(function (k) { return '<dt>' + esc(k.replace(/_/g, ' ')) + '</dt><dd>' + esc(i.exercise[k] == null ? '—' : i.exercise[k]) + '</dd>'; }).join('') + '<dt>Supplements</dt><dd>' + esc((i.supplements || {}).using || '—') + '</dd></dl>' +
      '<h2 style="margin-top:14px">Update activity or diet</h2><form id="iu" class="grid g2"><label>Activity level<select id="iuAct">' + opt([['sedentary', 'Sedentary'], ['moderate', 'Moderately active'], ['heavy', 'Highly active']], i.activity_level) + '</select></label><label>Food preference<select id="iuDiet">' + opt(DIET, i.diet_pref) + '</select></label><div><button class="btn">Save</button></div></form></div></div>';
    $('iu').addEventListener('submit', async function (e) { e.preventDefault(); if (await q(sb.from('client_intake').update({ activity_level: val('iuAct'), diet_pref: val('iuDiet') }).eq('client_id', ctx.id))) { toast('Saved'); viewClient(ctx.id, 'intake'); } });
  }

  /* ---- Targets ---- */
  async function tTargets(ctx) {
    var r = await Promise.all([
      q(sb.from('targets').select('*, profiles:set_by(full_name)').eq('client_id', ctx.id).order('created_at', { ascending: false })),
      q(sb.from('measurements').select('weight_kg, measured_on').eq('client_id', ctx.id).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1))
    ]);
    var hist = r[0] || [], w = ((r[1] || [])[0] || {}).weight_kg;
    var p = profileFor(ctx, w);
    var e = E.energy(p);
    $('tab').innerHTML = '<div class="grid g2"><div class="card"><h2>Calculate</h2>' +
      (e ? '<dl class="kv"><dt>Inputs</dt><dd>' + esc(p.sex) + ', ' + p.age + ' y, ' + n1(p.kg) + ' kg (latest), ' + esc(E.PAL_LABEL[p.activity]) + '</dd>' +
        '<dt>BMR (FAO/WHO/UNU 2004)</dt><dd>' + n0(e.bmr_fao_kcal) + ' kcal/day</dd><dt>BMR, ICMR-NIN adjusted</dt><dd>' + n0(e.bmr_kcal) + ' kcal/day (−' + (p.sex === 'male' ? 10 : 9) + '%)</dd>' +
        '<dt>Estimated requirement</dt><dd><b>' + n0(e.tdee_kcal) + ' kcal/day</b> (BMR × PAL ' + e.pal + ')</dd><dt>Sources</dt><dd>' + srcLink('ICMR_NIN_2020') + '; ' + srcLink('FAO_WHO_UNU_2004') + '</dd></dl>' +
        '<div class="note">Equations were derived for people of normal weight; at higher body weight they may overestimate needs. Review progress at each weigh-in and adjust.</div>' +
        '<form id="tf"><div class="grid g2"><label>Deficit<select id="tfDef">' + opt([[0, 'None (maintain)'], [250, '250 kcal/day'], [500, '500 kcal/day'], [750, '750 kcal/day (maximum)']], 500) + '</select></label>' +
        '<label>Energy target (kcal/day)<input id="tfK" type="number" step="10"></label><label>Protein (g/day)<input id="tfP" type="number"></label><label>Visible fat / oil (g/day)<input id="tfF" type="number" placeholder="20–50 (ICMR-NIN)"></label>' +
        '<label>Water (L/day)<input id="tfWa" type="number" step="0.1"></label><label>Steps per day<input id="tfSt" type="number" step="500"></label><label>Active minutes per week<input id="tfAm" type="number" step="10" placeholder="150–300 (WHO)"></label></div>' +
        '<label style="margin-top:8px">Reason / note<input id="tfR" placeholder="e.g. Week 3 review: steady 0.5 kg/week, keep deficit"></label>' +
        '<div id="tfChk"></div><div class="row" style="margin-top:10px"><button class="btn primary">Save targets</button></div></form>'
        : '<div class="note warn">Intake needs sex at birth, age, weight and activity level.</div>') +
      '<p class="fine" style="margin-top:10px">Safety limits (enforced by the database): at least ' + E.SAFETY.floorKcal.female + ' kcal/day (women) / ' + E.SAFETY.floorKcal.male + ' (men), deficit at most ' + E.SAFETY.maxDeficit + ' kcal/day — ' + srcLink('AHA_ACC_TOS_2013') + '; protein at least 0.83 g/kg — ' + srcLink('ICMR_NIN_2020') + '. Activity: ' + srcLink('WHO_PA_2020') + '.</p></div>' +
      '<div class="card"><h2>History</h2>' + (hist.map(function (t) { return '<div style="border-bottom:1px solid var(--line);padding:8px 0"><b>' + n0(t.kcal) + ' kcal · ' + t.protein_g + ' g protein</b><br><small>' + dt(t.created_at) + ' by ' + esc(t.profiles ? t.profiles.full_name : '') + ' · requirement ' + n0(t.basis.tdee_kcal) + ', deficit ' + n0(t.basis.checked_deficit_kcal) + (t.reason ? ' · ' + esc(t.reason) : '') + '</small></div>'; }).join('') || '<p class="muted">None yet.</p>') + '</div></div>';
    if (!e) return;
    function suggest() { var s = E.suggestTargets(p, Number(val('tfDef'))); $('tfK').value = s.kcal; $('tfP').value = s.protein_g; check(); return s; }
    function check() { var errs = E.checkTargets({ kcal: num('tfK'), protein_g: num('tfP') }, p); $('tfChk').innerHTML = errs.map(function (x) { return '<div class="note bad">' + esc(x) + '</div>'; }).join(''); }
    $('tfDef').addEventListener('change', suggest); $('tfK').addEventListener('input', check); $('tfP').addEventListener('input', check);
    suggest();
    $('tf').addEventListener('submit', async function (ev) {
      ev.preventDefault(); var s = E.suggestTargets(p, Number(val('tfDef')));
      var row = { client_id: ctx.id, kcal: num('tfK'), protein_g: num('tfP'), fat_g: num('tfF'), water_l: num('tfWa'), steps_per_day: num('tfSt'), active_minutes_per_week: num('tfAm'), reason: val('tfR'), basis: s.basis };
      if (await q(sb.from('targets').insert(row))) { toast('Targets saved'); viewClient(ctx.id, 'targets'); }
    });
  }

  /* ---- Plans ---- */
  async function tPlans(ctx) {
    var plans = await q(sb.from('plans').select('*').eq('client_id', ctx.id).order('week_start', { ascending: false })); if (!plans) return;
    var wk = monday(istToday());
    $('tab').innerHTML = '<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Weekly plans</h2>' +
      '<form id="np" class="row"><label class="row" style="flex-direction:row">Week starting <input id="npWk" type="date" value="' + wk + '" step="7"></label><button class="btn primary">New draft</button></form></div>' +
      '<table style="margin-top:10px"><thead><tr><th>Week</th><th>Status</th><th>Approved</th><th>Published</th></tr></thead><tbody>' +
      (plans.map(function (p) { return '<tr class="click" data-plan="' + p.id + '"><td>' + dt(p.week_start) + '</td><td><span class="chip ' + (p.status === 'published' ? 'ok' : p.status === 'approved' ? 'info' : '') + '">' + p.status + '</span></td><td>' + dtt(p.approved_at) + '</td><td>' + dtt(p.published_at) + '</td></tr>'; }).join('') || '<tr><td colspan="4" class="muted">No plans yet.</td></tr>') +
      '</tbody></table></div><div id="planEd"></div>';
    $('np').addEventListener('submit', async function (e) {
      e.preventDefault(); var t = await q(sb.from('targets').select('id').eq('client_id', ctx.id).order('created_at', { ascending: false }).limit(1));
      if (!t || !t.length) return fail({ message: 'Set targets before creating a plan.' });
      var p = await q(sb.from('plans').insert({ client_id: ctx.id, week_start: monday(val('npWk')), target_id: t[0].id }).select().single());
      if (p) { toast('Draft created'); await tPlans(ctx); openPlan(ctx, p.id); }
    });
    [].forEach.call(document.querySelectorAll('[data-plan]'), function (tr) { tr.addEventListener('click', function () { openPlan(ctx, tr.dataset.plan); }); });
    var cur = plans.find(function (p) { return p.week_start === wk && p.status !== 'archived'; }) || plans[0];
    if (cur) openPlan(ctx, cur.id);
  }

  async function openPlan(ctx, pid) {
    var r = await Promise.all([
      q(sb.from('plans').select('*, targets(*)').eq('id', pid).single()),
      q(sb.from('plan_meals').select('*, recipes(id, name, per_serving, diet_tags, status)').eq('plan_id', pid))
    ]);
    var p = r[0], meals = r[1] || []; if (!p) return;
    var draft = p.status === 'draft', t = p.targets || {}, diet = (ctx.intake || {}).diet_pref;
    var usedSlots = SLOTS.filter(function (s) { return ['breakfast', 'mid_morning', 'lunch', 'evening_snack', 'dinner'].indexOf(s[0]) >= 0 || meals.some(function (m) { return m.slot === s[0]; }); });
    var tot = [0, 0, 0, 0, 0, 0, 0].map(function () { return { kcal: 0, p: 0 }; });
    meals.forEach(function (m) { var ps = m.recipes.per_serving || {}; tot[m.day_index].kcal += (ps.kcal || 0) * m.servings; tot[m.day_index].p += (ps.protein_g || 0) * m.servings; });
    var conflicts = meals.filter(function (m) { return dietConflicts(diet, m.recipes.diet_tags).length; });
    var html = '<div class="card"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">Week of ' + dt(p.week_start) + ' <span class="chip">' + p.status + '</span></h2><small>Target ' + n0(t.kcal) + ' kcal · ' + (t.protein_g || '—') + ' g protein per day</small></div><div class="row">' +
      (draft ? '<button class="btn primary" id="pApprove">Approve plan</button><button class="btn danger" id="pDel">Delete draft</button>' : '') +
      (p.status === 'approved' ? '<button class="btn primary" id="pPublish">Publish to client</button><button class="btn" id="pUnapprove">Back to draft</button>' : '') +
      (p.status === 'published' ? '<button class="btn" id="pArchive">Archive</button><button class="btn" id="pCopy">Copy to new draft</button>' : '') + '</div></div>' +
      (conflicts.length ? '<div class="note bad">' + conflicts.length + ' meal(s) conflict with the client\'s food preference (' + esc(diet) + ').</div>' : '') +
      '<div class="grid g2" style="margin-top:10px"><label>Coach note to client<textarea id="pNote"' + (draft ? '' : ' disabled') + '>' + esc(p.coach_note) + '</textarea></label><label>Movement plan for the week<textarea id="pMove"' + (draft ? '' : ' disabled') + '>' + esc(p.movement_note) + '</textarea></label></div>' +
      (draft ? '<button class="btn sm" id="pSaveNotes" style="margin-top:6px">Save notes</button>' : '') +
      '<div class="tw" style="margin-top:12px"><div class="plan"><div class="h"></div>' + DAYS.map(function (d, i) { return '<div class="h">' + d + ' ' + addDays(p.week_start, i).slice(8) + '</div>'; }).join('');
    usedSlots.forEach(function (s) {
      html += '<div class="h">' + s[1] + '</div>';
      for (var d = 0; d < 7; d++) {
        html += '<div class="cell">' + meals.filter(function (m) { return m.day_index === d && m.slot === s[0]; }).map(function (m) {
          var ps = m.recipes.per_serving || {}, c = dietConflicts(diet, m.recipes.diet_tags);
          return '<div class="m' + (c.length ? ' bad' : '') + '" title="' + esc(m.recipes.name) + '"><span><b>' + esc(m.recipes.name) + '</b><br>' + m.servings + '× · ' + n0((ps.kcal || 0) * m.servings) + ' kcal' + (m.alternative_recipe_ids.length ? ' · ' + m.alternative_recipe_ids.length + ' swap' : '') + '</span>' + (draft ? '<button class="link" data-rm="' + m.id + '" aria-label="Remove">×</button>' : '') + '</div>';
        }).join('') + (draft ? '<button class="add" data-add="' + d + '|' + s[0] + '">+ add</button>' : '') + '</div>';
      }
    });
    html += '<div class="h">Day total</div>' + tot.map(function (x) {
      var pct = t.kcal ? Math.min(100, x.kcal / t.kcal * 100) : 0;
      return '<div class="tot"><b>' + n0(x.kcal) + '</b> kcal · ' + n0(x.p) + ' g P<div class="bar"><b class="' + (x.kcal > (t.kcal || 0) * 1.05 ? 'over' : '') + '" style="width:' + pct + '%"></b></div></div>';
    }).join('') + '</div></div>' + (draft ? '<p class="fine" style="margin-top:8px">Add slots: ' + SLOTS.filter(function (s) { return usedSlots.indexOf(s) < 0; }).map(function (s) { return '<button class="link" data-addslot="' + s[0] + '">' + s[1] + '</button>'; }).join(' · ') + '</p>' : '') +
      '<p class="fine">Only approved recipes can be approved into a plan. Publishing needs active consent and a completed safety screen (clearance where flagged). Published plans are locked.</p></div>';
    $('planEd').innerHTML = html;

    var reload = function () { openPlan(ctx, pid); };
    var setStatus = async function (st, msg) { if (await q(sb.from('plans').update({ status: st }).eq('id', pid))) { toast(msg); await tPlans(ctx); openPlan(ctx, pid); } };
    if ($('pApprove')) $('pApprove').onclick = function () { setStatus('approved', 'Plan approved'); };
    if ($('pPublish')) $('pPublish').onclick = function () { setStatus('published', 'Published to client'); };
    if ($('pUnapprove')) $('pUnapprove').onclick = function () { setStatus('draft', 'Back to draft'); };
    if ($('pArchive')) $('pArchive').onclick = function () { setStatus('archived', 'Archived'); };
    if ($('pDel')) $('pDel').onclick = async function () { if (await q(sb.from('plans').delete().eq('id', pid))) { toast('Draft deleted'); tPlans(ctx); } };
    if ($('pSaveNotes')) $('pSaveNotes').onclick = async function () { if (await q(sb.from('plans').update({ coach_note: val('pNote'), movement_note: val('pMove') }).eq('id', pid))) toast('Notes saved'); };
    if ($('pCopy')) $('pCopy').onclick = async function () {
      var t2 = await q(sb.from('targets').select('id').eq('client_id', ctx.id).order('created_at', { ascending: false }).limit(1));
      var np = await q(sb.from('plans').insert({ client_id: ctx.id, week_start: addDays(p.week_start, 7), target_id: t2[0].id, coach_note: p.coach_note, movement_note: p.movement_note }).select().single());
      if (!np) return;
      if (meals.length && !(await q(sb.from('plan_meals').insert(meals.map(function (m) { return { plan_id: np.id, day_index: m.day_index, slot: m.slot, recipe_id: m.recipe_id, servings: m.servings, alternative_recipe_ids: m.alternative_recipe_ids, note: m.note }; }))))) return;
      toast('Copied to week of ' + dt(np.week_start)); await tPlans(ctx); openPlan(ctx, np.id);
    };
    [].forEach.call(document.querySelectorAll('[data-rm]'), function (b) { b.onclick = async function (e) { e.stopPropagation(); if (await q(sb.from('plan_meals').delete().eq('id', b.dataset.rm))) reload(); }; });
    [].forEach.call(document.querySelectorAll('[data-addslot]'), function (b) { b.onclick = function () { usedSlots.push(SLOTS.find(function (s) { return s[0] === b.dataset.addslot; })); pickRecipe(ctx, pid, 0, b.dataset.addslot, reload); }; });
    [].forEach.call(document.querySelectorAll('[data-add]'), function (b) { b.onclick = function () { var a = b.dataset.add.split('|'); pickRecipe(ctx, pid, +a[0], a[1], reload); }; });
  }

  async function pickRecipe(ctx, pid, day, slot, done) {
    var list = await q(sb.from('recipes').select('id, name, meal_slots, per_serving, nutrition_score, diet_tags, status').eq('status', 'approved').order('name')); if (!list) return;
    var diet = (ctx.intake || {}).diet_pref;
    modal('<h2>' + esc(SLOT[slot]) + ' · ' + DAYS[day] + '</h2><div class="grid g3"><label>Servings<input id="prS" type="number" step="0.5" min="0.5" max="5" value="1"></label><label>Repeat on<select id="prRep">' + opt([['one', 'This day only'], ['all', 'All 7 days'], ['wk', 'Mon–Fri']]) + '</select></label><label>Search<input id="prQ" placeholder="name"></label></div>' +
      '<div class="res" id="prL"></div><p class="fine" style="margin-top:6px">Only approved recipes are listed. Recipes that conflict with the client\'s food preference are hidden. Swaps (pre-approved alternatives) can be chosen after adding.</p><div class="row" style="margin-top:8px"><button class="btn" data-close>Close</button></div>', function () {
      function draw() {
        var qv = (val('prQ') || '').toLowerCase();
        var ok = list.filter(function (r) { return !dietConflicts(diet, r.diet_tags).length && (!qv || r.name.toLowerCase().indexOf(qv) >= 0); });
        ok.sort(function (a, b) { return (b.meal_slots.indexOf(slot) >= 0) - (a.meal_slots.indexOf(slot) >= 0); });
        $('prL').innerHTML = ok.map(function (r) { var ps = r.per_serving || {}; return '<button data-r="' + r.id + '"><span><b>' + esc(r.name) + '</b>' + (r.meal_slots.indexOf(slot) >= 0 ? '' : ' <small>(not tagged for this meal)</small>') + '</span><small>' + n0(ps.kcal) + ' kcal · ' + n1(ps.protein_g) + ' g P · score ' + n0(r.nutrition_score) + '</small></button>'; }).join('') || '<div class="empty">No approved recipes fit. Approve recipes in the Recipes section.</div>';
        [].forEach.call($('prL').querySelectorAll('[data-r]'), function (b) {
          b.onclick = async function () {
            var days = val('prRep') === 'all' ? [0, 1, 2, 3, 4, 5, 6] : val('prRep') === 'wk' ? [0, 1, 2, 3, 4] : [day];
            var rows = days.map(function (d) { return { plan_id: pid, day_index: d, slot: slot, recipe_id: b.dataset.r, servings: num('prS') || 1 }; });
            if (await q(sb.from('plan_meals').insert(rows))) { closeModal(); done(); }
          };
        });
      }
      $('prQ').addEventListener('input', draw); draw();
    });
  }

  /* ---- Logs ---- */
  async function tLogs(ctx) {
    var r = await Promise.all([
      q(sb.from('meal_logs').select('*, recipes(name)').eq('client_id', ctx.id).order('eaten_at', { ascending: false }).limit(60)),
      q(sb.from('movement_logs').select('*, activities(display_name, met)').eq('client_id', ctx.id).order('performed_on', { ascending: false }).limit(60)),
      q(sb.from('daily_checkins').select('*').eq('client_id', ctx.id).order('day', { ascending: false }).limit(30))
    ]);
    var by = function (l) { return l.recorded_by && ctx.cl.auth_user_id && l.recorded_by === ctx.cl.auth_user_id ? 'client' : 'coach'; };
    $('tab').innerHTML = '<div class="row" style="margin-bottom:12px"><button class="btn" id="addMove">Log movement for client</button><button class="btn" id="addMeal">Log meal for client</button><small class="muted">Use when the client reports by phone or WhatsApp. Each entry records who logged it.</small></div>' +
      '<div class="grid g2"><div class="card tw"><h2>Meals</h2><table><thead><tr><th>When</th><th>Meal</th><th>What</th><th class="num">kcal</th><th>By</th></tr></thead><tbody>' +
      ((r[0] || []).map(function (l) { return '<tr><td>' + dtt(l.eaten_at) + '</td><td>' + esc(SLOT[l.slot] || '') + '<br><span class="chip">' + esc(l.adherence.replace('_', ' ')) + '</span></td><td>' + esc(l.recipes ? l.recipes.name : l.description) + (l.servings && l.servings != 1 ? ' ×' + l.servings : '') + '</td><td class="num">' + n0(l.kcal_est) + '<br><small>' + esc(l.kcal_basis || '') + '</small></td><td>' + by(l) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">None</td></tr>') + '</tbody></table></div>' +
      '<div class="card tw"><h2>Movement</h2><table><thead><tr><th>Date</th><th>Activity</th><th class="num">Min</th><th class="num">Est. kcal</th><th class="num">Client kcal</th><th>By</th></tr></thead><tbody>' +
      ((r[1] || []).map(function (l) { return '<tr><td>' + dt(l.performed_on) + '</td><td>' + esc(l.activities ? l.activities.display_name : (l.custom_activity || 'Steps')) + (l.steps ? '<br><small>' + n0(l.steps) + ' steps</small>' : '') + (l.met_used ? '<br><small>' + l.met_used + ' MET · ' + n1(l.weight_kg_used) + ' kg</small>' : '') + '</td><td class="num">' + (l.minutes || '—') + '</td><td class="num">' + n0(l.kcal_gross_est) + '<br><small>net ' + n0(l.kcal_net_est) + '</small></td><td class="num">' + n0(l.kcal_user) + '</td><td>' + by(l) + '</td></tr>'; }).join('') || '<tr><td colspan="6" class="muted">None</td></tr>') + '</tbody></table>' +
      '<p class="fine">Estimate = MET × body weight × hours; net excludes resting energy (MET − 1). ' + srcLink('COMPENDIUM_2024') + '. Movement energy is not added to the food target.</p></div></div>' +
      '<div class="card tw"><h2>Daily check-ins</h2><table><thead><tr><th>Day</th><th class="num">Water L</th><th class="num">Sleep h</th><th class="num">Energy</th><th class="num">Hunger</th><th class="num">Mood</th><th>Note</th></tr></thead><tbody>' +
      ((r[2] || []).map(function (c) { return '<tr><td>' + dt(c.day) + '</td><td class="num">' + n1(c.water_l) + '</td><td class="num">' + n1(c.sleep_h) + '</td><td class="num">' + (c.energy || '—') + '/5</td><td class="num">' + (c.hunger || '—') + '/5</td><td class="num">' + (c.mood || '—') + '/5</td><td>' + esc(c.note) + '</td></tr>'; }).join('') || '<tr><td colspan="7" class="muted">None</td></tr>') + '</tbody></table></div>';
    $('addMove').onclick = function () { movementForm(ctx); };
    $('addMeal').onclick = function () { mealForm(ctx); };
  }

  function movementForm(ctx) {
    var cats = [['walk', 'Walking'], ['run', 'Running'], ['cycle', 'Cycling'], ['yoga', 'Yoga & stretching'], ['strength', 'Strength & fitness'], ['dance', 'Dance & aerobics'], ['sport', 'Sports & swimming'], ['home', 'Home & chores'], ['work', 'Work']];
    modal('<h2>Log movement</h2><div class="grid g2"><label>Date<input id="mvD" type="date" value="' + istToday() + '" max="' + istToday() + '"></label><label>Type<select id="mvC">' + opt(cats) + '<option value="custom">Other (describe)</option><option value="steps">Steps only</option></select></label></div>' +
      '<label id="mvAw" style="margin-top:8px">Activity<select id="mvA"></select></label><label id="mvCw" class="hidden" style="margin-top:8px">Describe activity<input id="mvCustom"></label>' +
      '<div class="grid g3" style="margin-top:8px"><label id="mvMw">Minutes<input id="mvM" type="number" min="1" max="600"></label><label>Steps (optional)<input id="mvS" type="number" min="0" max="100000"></label><label>Client\'s own kcal (optional)<input id="mvK" type="number" min="0" max="5000"></label></div>' +
      '<div id="mvEst" class="note"></div><div class="row"><button class="btn primary" id="mvSave">Save</button><button class="btn" data-close>Cancel</button></div>', function () {
      var w = null;
      sb.from('measurements').select('weight_kg').eq('client_id', ctx.id).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1).then(function (r) { w = r.data && r.data[0] ? +r.data[0].weight_kg : (ctx.intake || {}).weight_kg; est(); });
      function fill() {
        var c = val('mvC'); $('mvAw').classList.toggle('hidden', c === 'custom' || c === 'steps'); $('mvCw').classList.toggle('hidden', c !== 'custom'); $('mvMw').classList.toggle('hidden', c === 'steps');
        $('mvA').innerHTML = S.activities.filter(function (a) { return a.category === c; }).map(function (a) { return '<option value="' + a.code + '">' + esc(a.display_name) + ' — ' + a.met + ' MET</option>'; }).join(''); est();
      }
      function est() {
        var a = S.activities.find(function (x) { return x.code === val('mvA'); }), c = val('mvC');
        if (c === 'custom' || c === 'steps' || !a) { $('mvEst').textContent = 'No energy estimate for this entry; the client\'s own figure is kept if given.'; return; }
        var k = E.movementKcal(a.met, w, num('mvM'));
        $('mvEst').innerHTML = k ? 'Estimate ≈ <b>' + k.gross + ' kcal</b> (net of rest ' + k.net + ') = ' + a.met + ' MET × ' + n1(w) + ' kg × ' + num('mvM') + ' min. Compendium code ' + a.code + ': “' + esc(a.description) + '”.' : 'Enter minutes to see the estimate.';
      }
      $('mvC').onchange = fill; $('mvA').onchange = est; $('mvM').oninput = est; fill();
      $('mvSave').onclick = async function () {
        var c = val('mvC');
        var row = { client_id: ctx.id, performed_on: val('mvD'), activity_code: c === 'custom' || c === 'steps' ? null : val('mvA'), custom_activity: c === 'custom' ? val('mvCustom') : null, minutes: c === 'steps' ? null : num('mvM'), steps: num('mvS'), kcal_user: num('mvK'), note: 'Logged by coach' };
        if (await q(sb.from('movement_logs').insert(row))) { closeModal(); toast('Saved'); viewClient(ctx.id, 'logs'); }
      };
    });
  }
  async function mealForm(ctx) {
    var recs = await q(sb.from('recipes').select('id, name').eq('status', 'approved').order('name')) || [];
    modal('<h2>Log meal</h2><div class="grid g2"><label>When<input id="mlT" type="datetime-local"></label><label>Meal<select id="mlS">' + opt(SLOTS) + '</select></label>' +
      '<label>What happened<select id="mlA">' + opt([['as_planned', 'Ate as planned'], ['swapped', 'Swapped'], ['skipped', 'Skipped'], ['extra', 'Extra / unplanned'], ['unplanned', 'No plan']]) + '</select></label><label>Recipe (if any)<select id="mlR"><option value="">—</option>' + opt(recs.map(function (r) { return [r.id, r.name]; })) + '</select></label>' +
      '<label>Servings<input id="mlN" type="number" step="0.5" value="1"></label><label>Description (if not a recipe)<input id="mlD"></label><label>Client\'s kcal estimate (if not a recipe)<input id="mlK" type="number"></label></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn primary" id="mlSave">Save</button><button class="btn" data-close>Cancel</button></div>', function () {
      var now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); $('mlT').value = now;
      $('mlSave').onclick = async function () {
        var row = { client_id: ctx.id, eaten_at: new Date(val('mlT')).toISOString(), slot: val('mlS'), adherence: val('mlA'), recipe_id: val('mlR'), servings: num('mlN'), description: val('mlD'), kcal_est: num('mlK') };
        if (await q(sb.from('meal_logs').insert(row))) { closeModal(); toast('Saved'); viewClient(ctx.id, 'logs'); }
      };
    });
  }

  /* ---- Measurements ---- */
  async function tMeasure(ctx) {
    var m = await q(sb.from('measurements').select('*').eq('client_id', ctx.id).order('measured_on', { ascending: false })); if (!m) return;
    var inch = function (cm) { return cm == null ? '—' : n1(cm / 2.54); };
    $('tab').innerHTML = '<div class="card"><h2>Add measurement</h2><form id="mf" class="grid g4"><label>Date<input id="mfD" type="date" value="' + istToday() + '" max="' + istToday() + '"></label><label>Weight (kg)<input id="mfW" type="number" step="0.1" min="30" max="250"></label>' +
      ['Chest', 'Waist', 'Hips', 'Thighs', 'Arms'].map(function (k) { return '<label>' + k + ' (in)<input id="mf' + k + '" type="number" step="0.1"></label>'; }).join('') + '<div class="row" style="align-items:flex-end"><button class="btn primary">Save</button></div></form>' +
      '<p class="fine">Ask clients to weigh at the same time of day, after the toilet, before food. Water retention around periods can mask progress for a few days.</p></div>' +
      '<div class="card tw"><table><thead><tr><th>Date</th><th class="num">Weight kg</th><th class="num">Chest in</th><th class="num">Waist in</th><th class="num">Hips in</th><th class="num">Thighs in</th><th class="num">Arms in</th><th>Note</th></tr></thead><tbody>' +
      m.map(function (x) { return '<tr><td>' + dt(x.measured_on) + '</td><td class="num">' + n1(x.weight_kg) + '</td><td class="num">' + inch(x.chest_cm) + '</td><td class="num">' + inch(x.waist_cm) + '</td><td class="num">' + inch(x.hips_cm) + '</td><td class="num">' + inch(x.thighs_cm) + '</td><td class="num">' + inch(x.arms_cm) + '</td><td>' + esc(x.note) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    $('mf').addEventListener('submit', async function (e) {
      e.preventDefault(); var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
      if (await q(sb.from('measurements').insert({ client_id: ctx.id, measured_on: val('mfD'), weight_kg: num('mfW'), chest_cm: cm('mfChest'), waist_cm: cm('mfWaist'), hips_cm: cm('mfHips'), thighs_cm: cm('mfThighs'), arms_cm: cm('mfArms') }))) { toast('Saved'); viewClient(ctx.id, 'measure'); }
    });
  }

  /* ---- Reviews & pauses ---- */
  async function tReviews(ctx) {
    var r = await Promise.all([
      q(sb.from('reviews').select('*, profiles:coach_id(full_name)').eq('client_id', ctx.id).order('created_at', { ascending: false })),
      q(sb.from('pauses').select('*').eq('client_id', ctx.id).order('starts_on', { ascending: false }))
    ]);
    $('tab').innerHTML = '<div class="grid g2"><div class="card"><h2>Add review</h2><form id="rf"><label>Type<select id="rfK">' + opt([['routine_weekly', 'Routine weekly review'], ['triage', 'Triage follow-up'], ['check_in_call', 'Check-in call']]) + '</select></label>' +
      '<label style="margin-top:8px">Summary<textarea id="rfS" required placeholder="What you checked, what changed, next step"></textarea></label><div class="row" style="margin-top:8px"><button class="btn primary">Save review</button></div></form>' +
      '<div style="margin-top:12px">' + ((r[0] || []).map(function (x) { return '<div style="border-top:1px solid var(--line);padding:8px 0"><b>' + esc(x.kind.replace(/_/g, ' ')) + '</b> · <small>' + dtt(x.created_at) + ' · ' + esc(x.profiles ? x.profiles.full_name : '') + '</small><br>' + esc(x.summary) + '</div>'; }).join('') || '<p class="muted">No reviews yet.</p>') + '</div></div>' +
      '<div class="card"><h2>Pauses and real-life events</h2><form id="pf" class="grid g2"><label>From<input id="pfA" type="date" required></label><label>To<input id="pfB" type="date" required></label><label>Reason<select id="pfR">' + opt([['wedding_function', 'Wedding function'], ['travel', 'Travel'], ['illness', 'Illness'], ['family', 'Family'], ['work', 'Work'], ['other', 'Other']]) + '</select></label><label>Note<input id="pfN"></label><div><button class="btn">Add pause</button></div></form>' +
      '<p class="fine">During a pause, missing logs are not flagged. Logging still counts and stays visible.</p>' +
      ((r[1] || []).map(function (x) { return '<div style="border-top:1px solid var(--line);padding:8px 0">' + dt(x.starts_on) + ' – ' + dt(x.ends_on) + ' · <b>' + esc(x.reason.replace('_', ' ')) + '</b> ' + esc(x.note) + '</div>'; }).join('')) + '</div></div>';
    $('rf').addEventListener('submit', async function (e) { e.preventDefault(); if (await q(sb.from('reviews').insert({ client_id: ctx.id, coach_id: S.me.id, kind: val('rfK'), summary: val('rfS') }))) { toast('Review saved'); viewClient(ctx.id, 'reviews'); } });
    $('pf').addEventListener('submit', async function (e) { e.preventDefault(); if (await q(sb.from('pauses').insert({ client_id: ctx.id, starts_on: val('pfA'), ends_on: val('pfB'), reason: val('pfR'), note: val('pfN') }))) { toast('Pause added'); viewClient(ctx.id, 'reviews'); } });
  }

  var INQ_N = [['protein_g', 'Protein'], ['calcium_mg', 'Calcium'], ['magnesium_mg', 'Magnesium'], ['iron_mg', 'Iron'], ['zinc_mg', 'Zinc'], ['folate_ug', 'Folate'], ['vit_b12_ug', 'Vitamin B12']];
  function inqTable(rec) {
    var d = rec.score_detail; if (!d || !d.female) return '';
    return '<h3 style="margin-top:12px">Nutrient quality per calorie (INQ)</h3><table><thead><tr><th>Nutrient</th><th class="num">Woman</th><th class="num">Man</th></tr></thead><tbody>' +
      INQ_N.map(function (n) { return '<tr><td>' + n[1] + '</td><td class="num">' + inqChip(d.female.inq[n[0]]) + '</td><td class="num">' + inqChip(d.male.inq[n[0]]) + '</td></tr>'; }).join('') +
      '</tbody></table><p class="fine">INQ 1.0 = supplies this nutrient in proportion to its share of the ICMR-NIN 2020 daily energy requirement. Above 1 is good; the score caps each nutrient at 1.</p>';
  }
  function inqChip(v) { return v == null ? '—' : '<span class="chip ' + (v >= 1 ? 'ok' : v >= 0.5 ? 'warn' : 'bad') + '">' + v + '</span>'; }

  /* ---------------- Recipes ---------------- */
  async function viewRecipes() {
    var list = await q(sb.from('recipes').select('id, name, status, servings, prep_method, meal_slots, per_serving, nutrition_score, nutrition_score_male, diet_tags, updated_at').order('status').order('name')); if (!list) return;
    $('main').innerHTML = '<div class="head"><div><h1>Recipes</h1><small>Every recipe is built from cited food data and must be approved by a coach before it can go into a plan.</small></div><span class="sp"></span><button class="btn primary" id="newRec">New recipe</button></div>' +
      '<div class="card tw"><table><thead><tr><th>Recipe</th><th>Status</th><th>Meals</th><th class="num">kcal / serving</th><th class="num">Protein g</th><th class="num">Score ♀</th><th class="num">Score ♂</th><th>Contains</th></tr></thead><tbody>' +
      list.map(function (r) { var ps = r.per_serving || {}; return '<tr class="click" data-go="#/recipes/' + r.id + '"><td><b>' + esc(r.name) + '</b><br><small>' + esc(r.prep_method || '') + ' · serves ' + r.servings + '</small></td><td><span class="chip ' + (r.status === 'approved' ? 'ok' : r.status === 'draft' ? 'warn' : '') + '">' + r.status + '</span></td><td>' + r.meal_slots.map(function (s) { return esc(SLOT[s]); }).join(', ') + '</td><td class="num">' + n0(ps.kcal) + '</td><td class="num">' + n1(ps.protein_g) + '</td><td class="num">' + n0(r.nutrition_score) + '</td><td class="num">' + n0(r.nutrition_score_male) + '</td><td>' + r.diet_tags.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('') + '</td></tr>'; }).join('') +
      '</tbody></table><p class="fine" style="margin-top:8px">Score (0–100): how well a serving supplies protein, calcium, magnesium, iron, zinc, folate and vitamin B12 relative to its energy, for the reference Indian woman (♀) and man (♂) — ' + srcLink('SCORE_METHOD_V1') + ', using ' + srcLink('ICMR_NIN_2020') + ' and the ' + srcLink('INQ_1979') + '. Recipes only; never applied to people.</p></div>';
    bindGo();
    $('newRec').onclick = async function () { var r = await q(sb.from('recipes').insert({ name: 'New recipe', servings: 2 }).select().single()); if (r) location.hash = '#/recipes/' + r.id; };
  }

  async function viewRecipe(id) {
    var r = await Promise.all([
      q(sb.from('recipes').select('*').eq('id', id).single()),
      q(sb.from('recipe_ingredients').select('*, foods(*)').eq('recipe_id', id).order('position')),
      q(sb.rpc('recipe_qa', { rid: id }))
    ]);
    var rec = r[0], ing = r[1] || [], qa = r[2] || []; if (!rec) return;
    var draft = rec.status === 'draft', ps = rec.per_serving || {};
    var NUT = [['kcal', 'Energy', 'kcal'], ['protein_g', 'Protein', 'g'], ['fat_g', 'Fat', 'g'], ['carb_g', 'Carbohydrate', 'g'], ['fibre_g', 'Fibre', 'g'], ['iron_mg', 'Iron', 'mg'], ['calcium_mg', 'Calcium', 'mg'], ['magnesium_mg', 'Magnesium', 'mg'], ['potassium_mg', 'Potassium', 'mg'], ['zinc_mg', 'Zinc', 'mg'], ['folate_ug', 'Folate', 'µg'], ['vit_b12_ug', 'Vitamin B12', 'µg'], ['vit_e_mg', 'Vitamin E', 'mg'], ['sodium_mg', 'Sodium (from ingredients, excludes added salt)', 'mg']];
    $('main').innerHTML = '<div class="head"><div><small><a href="#/recipes">Recipes</a></small><h1>' + esc(rec.name) + ' <span class="chip ' + (draft ? 'warn' : 'ok') + '">' + rec.status + '</span></h1>' + (rec.approved_at ? '<small>Approved ' + dtt(rec.approved_at) + '</small>' : '') + '</div><span class="sp"></span>' +
      (draft ? '<button class="btn primary" id="rApprove">Approve recipe</button><button class="btn danger" id="rDel">Delete draft</button>' : '<button class="btn" id="rDup">Duplicate as new draft</button>' + (rec.status === 'approved' ? '<button class="btn" id="rRetire">Retire</button>' : '')) + '</div>' +
      (qa.length ? '<div class="note warn"><b>' + (draft ? 'Check before approving' : 'Ingredient data flagged for verification') + ':</b><br>' + qa.map(esc).join('<br>') + '</div>' : '') +
      '<div class="grid g2"><div class="card"><h2>Details</h2><form id="rf"><label>Name<input id="rfN" value="' + esc(rec.name) + '"' + (draft ? '' : ' disabled') + '></label>' +
      '<div class="grid g2" style="margin-top:8px"><label>Preparation<input id="rfP" value="' + esc(rec.prep_method) + '"' + (draft ? '' : ' disabled') + '></label><label>Servings<input id="rfS" type="number" min="1" max="50" value="' + rec.servings + '"' + (draft ? '' : ' disabled') + '></label></div>' +
      '<p style="margin:8px 0 4px;font-size:12.5px;font-weight:600;color:var(--muted)">Suitable for</p><div class="row">' + SLOTS.map(function (s) { return '<label class="row" style="flex-direction:row;font-weight:500"><input type="checkbox" data-slot value="' + s[0] + '"' + (rec.meal_slots.indexOf(s[0]) >= 0 ? ' checked' : '') + (draft ? '' : ' disabled') + '> ' + s[1] + '</label>'; }).join('') + '</div>' +
      '<label style="margin-top:8px">Method (one step per line)<textarea id="rfM" rows="6"' + (draft ? '' : ' disabled') + '>' + esc((rec.steps || []).join('\n')) + '</textarea></label>' +
      (draft ? '<div class="row" style="margin-top:8px"><button class="btn">Save details</button></div>' : '') + '</form></div>' +
      '<div class="card"><h2>Per serving</h2><table><tbody>' + NUT.map(function (k) { return '<tr><td>' + k[1] + '</td><td class="num">' + (k[0] === 'iron_mg' || k[0] === 'zinc_mg' || k[0] === 'vit_b12_ug' || k[0] === 'vit_e_mg' ? (ps[k[0]] == null ? '—' : ps[k[0]]) : n1(ps[k[0]])) + ' ' + k[2] + '</td></tr>'; }).join('') +
      '<tr><td><b>Nutrition score — woman / man</b></td><td class="num"><b>' + n0(rec.nutrition_score) + ' / ' + n0(rec.nutrition_score_male) + '</b> of 100</td></tr></tbody></table>' + inqTable(rec) +
      (ps.b12_incomplete ? '<p class="fine" style="margin-top:6px">Vitamin B12 is not reported in IFCT for some ingredients here; the B12 figure may be understated.</p>' : '') + '<p class="fine" style="margin-top:6px">Weights are raw edible portion. Cooking water and salt are not counted; nutrient losses during cooking are not modelled. Sources: ' + (ps.sources || []).map(srcLink).join('; ') + '.</p></div></div>' +
      '<div class="card"><h2>Ingredients</h2><table><thead><tr><th>Food</th><th>Source</th><th class="num">Grams (raw)</th><th class="num">kcal</th><th></th></tr></thead><tbody>' +
      (ing.map(function (i) { return '<tr><td>' + esc(i.foods.name) + (i.foods.qa_flag ? ' <span class="chip warn" title="' + esc(i.foods.qa_flag) + '">verify</span>' : '') + '<br><small>' + esc(i.food_id) + (i.foods.verification ? ' · ' + esc(i.foods.verification) : '') + '</small></td><td>' + srcLink(i.foods.source_id) + '</td><td class="num">' + (draft ? '<input type="number" min="1" max="5000" step="1" value="' + i.grams + '" data-g="' + i.id + '" style="width:90px;text-align:right">' : i.grams) + '</td><td class="num">' + n0(i.foods.kcal * i.grams / 100) + '</td><td>' + (draft ? '<button class="link" data-del="' + i.id + '">Remove</button>' : '') + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="muted">No ingredients yet.</td></tr>') + '</tbody></table>' +
      (draft ? '<div class="grid g3" style="margin-top:10px"><label>Add food (search Indian or English name)<input id="fq" placeholder="e.g. paneer, moong dal, palak"></label><label>Grams (raw)<input id="fg" type="number" min="1" value="100"></label></div><div id="fr" class="res"></div>' : '') + '</div>';

    if (draft) {
      $('rf').addEventListener('submit', async function (e) {
        e.preventDefault(); var steps = (val('rfM') || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        if (await q(sb.from('recipes').update({ name: val('rfN'), prep_method: val('rfP'), servings: num('rfS'), steps: steps, meal_slots: [].map.call(document.querySelectorAll('[data-slot]:checked'), function (x) { return x.value; }) }).eq('id', id))) { toast('Saved'); viewRecipe(id); }
      });
      $('rApprove').onclick = function () {
        modal('<h2>Approve “' + esc(rec.name) + '”?</h2><p>You confirm the ingredients, quantities and method are correct and suitable for clients. ' + (qa.length ? '<b>Some ingredients are flagged for verification against the printed source.</b>' : '') + ' Approved recipes are locked; changes need a new version.</p><div class="row" style="margin-top:10px"><button class="btn primary" id="apY">Approve</button><button class="btn" data-close>Cancel</button></div>', function () {
          $('apY').onclick = async function () { if (await q(sb.from('recipes').update({ status: 'approved' }).eq('id', id))) { closeModal(); toast('Approved'); viewRecipe(id); } };
        });
      };
      $('rDel').onclick = async function () { if (await q(sb.from('recipes').delete().eq('id', id))) { toast('Deleted'); location.hash = '#/recipes'; } };
      [].forEach.call(document.querySelectorAll('[data-del]'), function (b) { b.onclick = async function () { if (await q(sb.from('recipe_ingredients').delete().eq('id', b.dataset.del))) viewRecipe(id); }; });
      [].forEach.call(document.querySelectorAll('[data-g]'), function (inp) { inp.onchange = async function () { if (await q(sb.from('recipe_ingredients').update({ grams: Number(inp.value) }).eq('id', inp.dataset.g))) viewRecipe(id); }; });
      var tmr; $('fq').addEventListener('input', function () {
        clearTimeout(tmr); tmr = setTimeout(async function () {
          var s = (val('fq') || '').replace(/[%,()]/g, ' ').trim(); if (s.length < 2) { $('fr').innerHTML = ''; return; }
          var res = await q(sb.from('foods').select('id, name, local_names, kcal, protein_g, source_id, qa_flag').or('name.ilike.%' + s + '%,local_names.ilike.%' + s + '%').order('source_id').limit(40)); if (!res) return;
          res.sort(function (a, b) { return (a.source_id === 'IFCT_2017' ? 0 : 1) - (b.source_id === 'IFCT_2017' ? 0 : 1); });
          $('fr').innerHTML = res.map(function (f) { return '<button data-f="' + f.id + '"><span><b>' + esc(f.name) + '</b>' + (f.qa_flag ? ' <span class="chip warn">verify</span>' : '') + '<br><small>' + esc((f.local_names || '').slice(0, 80)) + '</small></span><small>' + esc(f.source_id) + '<br>' + n0(f.kcal) + ' kcal · ' + n1(f.protein_g) + ' g P /100 g</small></button>'; }).join('') || '<div class="empty">No match. Load the full food database from Admin if only starter foods are present.</div>';
          [].forEach.call($('fr').querySelectorAll('[data-f]'), function (b) { b.onclick = async function () { if (await q(sb.from('recipe_ingredients').insert({ recipe_id: id, food_id: b.dataset.f, grams: num('fg') || 100, position: ing.length }))) viewRecipe(id); }; });
        }, 250);
      });
    } else {
      $('rDup').onclick = async function () {
        var nr = await q(sb.from('recipes').insert({ name: rec.name + ' (v2)', servings: rec.servings, prep_method: rec.prep_method, steps: rec.steps, meal_slots: rec.meal_slots }).select().single()); if (!nr) return;
        if (ing.length && !(await q(sb.from('recipe_ingredients').insert(ing.map(function (i) { return { recipe_id: nr.id, food_id: i.food_id, grams: i.grams, position: i.position }; }))))) return;
        location.hash = '#/recipes/' + nr.id;
      };
      if ($('rRetire')) $('rRetire').onclick = async function () { if (await q(sb.from('recipes').update({ status: 'retired' }).eq('id', id))) { toast('Retired'); viewRecipe(id); } };
    }
  }

  /* ---------------- Activities & Sources ---------------- */
  function viewActivities() {
    $('main').innerHTML = '<div class="head"><div><h1>Activities</h1><small>Movement options clients can log. MET values from the ' + srcLink('COMPENDIUM_2024') + '.</small></div></div>' +
      '<div class="card tw"><table><thead><tr><th>Shown as</th><th>Code</th><th class="num">MET</th><th>Published description</th><th class="num">kcal / 30 min at 60 kg</th><th>Checked against source</th></tr></thead><tbody>' +
      S.activities.map(function (a) { return '<tr><td><b>' + esc(a.display_name) + '</b><br><small>' + esc(a.category) + '</small></td><td>' + a.code + '</td><td class="num">' + a.met + '</td><td><small>' + esc(a.description) + '</small></td><td class="num">' + E.movementKcal(a.met, 60, 30).gross + '</td><td>' + (a.verified_against_source ? '<span class="chip ok">Yes</span>' : '<span class="chip warn">Pending</span>') + '</td></tr>'; }).join('') +
      '</tbody></table><p class="fine" style="margin-top:8px">Values are for adults 19–59. Estimates are less accurate for people with obesity and for adults 60+. Indian folk and sangeet dances have no specific Compendium entry; the closest general dance codes are used.</p></div>';
  }
  async function viewSources() {
    var list = Object.keys(S.sources).map(function (k) { return S.sources[k]; });
    var refs = await q(sb.from('nutrient_references').select('*').order('nutrient')) || [];
    var byN = {}; refs.forEach(function (r) { (byN[r.nutrient] = byN[r.nutrient] || {})[r.sex] = r; });
    $('main').innerHTML = '<div class="head"><div><h1>Sources</h1><small>Every figure in the app points to one of these.</small></div></div>' +
      '<div class="card tw"><h2>Reference values used for recipe scores (ICMR-NIN 2020, sedentary reference adults)</h2><table><thead><tr><th>Nutrient</th><th class="num">Woman (55 kg)</th><th class="num">Man (65 kg)</th><th>Type</th><th>Note</th></tr></thead><tbody>' +
      Object.keys(byN).map(function (k) { var f = byN[k].female || {}, m = byN[k].male || {}; return '<tr><td>' + esc(k) + '</td><td class="num">' + esc(f.value) + ' ' + esc(f.unit) + '</td><td class="num">' + esc(m.value) + ' ' + esc(m.unit) + '</td><td>' + esc(f.kind || m.kind) + '</td><td><small>' + esc(f.note || m.note || '') + '</small></td></tr>'; }).join('') + '</tbody></table></div>' +
      list.map(function (s) { return '<div class="card"><h3><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '</a> <span class="chip ' + (s.licence_status === 'to_verify' ? 'warn' : '') + '">' + esc(s.licence_status.replace('_', ' ')) + '</span></h3><p>' + esc(s.citation) + '</p>' + (s.notes ? '<p class="muted" style="margin-top:4px">' + esc(s.notes) + '</p>' : '') + '<p class="fine">ID ' + esc(s.id) + '</p></div>'; }).join('');
  }

  /* ---------------- Admin ---------------- */
  async function viewAdmin(tab) {
    var T = [['users', 'People & roles'], ['foods', 'Food database'], ['requests', 'Data requests'], ['retention', 'Retention'], ['audit', 'Audit log']];
    $('main').innerHTML = '<div class="head"><div><h1>Admin</h1></div></div><nav class="tabs">' + T.map(function (t) { return '<a href="#/admin/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav><div id="tab"></div>';
    if (tab === 'users') {
      var p = await q(sb.from('profiles').select('*').order('created_at')); if (!p) return;
      $('tab').innerHTML = '<div class="card tw"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Credentials</th><th></th></tr></thead><tbody>' + p.map(function (u) { return '<tr><td>' + esc(u.full_name || '—') + '</td><td>' + esc(u.email) + '</td><td><select data-role="' + u.id + '">' + opt([['client', 'Client'], ['coach', 'Coach'], ['admin', 'Admin']], u.role) + '</select></td><td><input data-cred="' + u.id + '" value="' + esc(u.credentials) + '" placeholder="e.g. FITTR Nutrition Academy certified"></td><td><button class="btn sm" data-save="' + u.id + '">Save</button></td></tr>'; }).join('') + '</tbody></table>' +
        '<p class="fine" style="margin-top:8px">New staff: ask them to create an account (Supabase Auth invite), then set their role here. Role changes are audited.</p></div>';
      [].forEach.call(document.querySelectorAll('[data-save]'), function (b) { b.onclick = async function () { var id = b.dataset.save; if (await q(sb.rpc('set_user_role', { target: id, new_role: document.querySelector('[data-role="' + id + '"]').value, cred: document.querySelector('[data-cred="' + id + '"]').value || null }))) toast('Saved'); }; });
    } else if (tab === 'foods') {
      var c = await sb.from('foods').select('source_id', { count: 'exact', head: true });
      $('tab').innerHTML = '<div class="card"><h2>Food composition data</h2><p>Currently loaded: <b>' + (c.count || 0) + '</b> foods.</p><p class="muted">Loads ' + srcLink('IFCT_2017') + ' (542 foods) and ' + srcLink('USDA_SR28') + ' (5,769 foods, used only where IFCT has no equivalent) from the app\'s bundled data file. Existing foods are updated; nothing is deleted. Foods whose stored energy differs from their macronutrients are flagged for verification.</p>' +
        '<div class="note warn">Confirm the ICMR-NIN licence terms for commercial use of IFCT 2017 before using it with paying clients.</div><button class="btn primary" id="loadFoods">Load / refresh food database</button> <span id="lfMsg" class="muted"></span></div>';
      $('loadFoods').onclick = async function () {
        var b = this; b.disabled = true; $('lfMsg').textContent = 'Downloading…';
        try {
          var data = await (await fetch('data/foods.json', { cache: 'no-store' })).json();
          for (var i = 0; i < data.length; i += 500) {
            $('lfMsg').textContent = 'Loading ' + Math.min(i + 500, data.length) + ' / ' + data.length + '…';
            var r = await sb.from('foods').upsert(data.slice(i, i + 500), { onConflict: 'id' }); if (r.error) throw r.error;
          }
          $('lfMsg').textContent = 'Done: ' + data.length + ' foods.'; toast('Food database loaded');
        } catch (e) { fail(e); $('lfMsg').textContent = 'Stopped.'; } finally { b.disabled = false; }
      };
    } else if (tab === 'requests') {
      var d = await q(sb.from('data_requests').select('*, clients(full_name)').order('received_at', { ascending: false })); if (!d) return;
      $('tab').innerHTML = '<div class="card tw"><table><thead><tr><th>Received</th><th>Client</th><th>Kind</th><th>Details</th><th>Status</th><th>Resolution</th></tr></thead><tbody>' + (d.map(function (x) { return '<tr><td>' + dtt(x.received_at) + '</td><td>' + esc(x.clients ? x.clients.full_name : '—') + '</td><td>' + esc(x.kind.replace('_', ' ')) + '</td><td><small>' + esc(x.details) + '</small></td><td><select data-st="' + x.id + '">' + opt([['open', 'Open'], ['in_progress', 'In progress'], ['closed', 'Closed']], x.status) + '</select></td><td><input data-res="' + x.id + '" value="' + esc(x.resolution) + '"><div class="row" style="margin-top:4px"><button class="btn sm" data-rs="' + x.id + '">Save</button>' + (x.kind === 'erasure' && x.client_id && x.status !== 'closed' ? '<button class="btn sm danger" data-erase="' + x.client_id + '" data-name="' + esc(x.clients ? x.clients.full_name : '') + '">Erase client</button>' : '') + '</div></td></tr>'; }).join('') || '<tr><td colspan="6" class="muted">None</td></tr>') + '</tbody></table>' +
        '<p class="fine" style="margin-top:8px">Rights of Data Principals under the DPDP Act, 2023: access, correction, erasure, withdrawal, grievance redressal and nomination. ' + srcLink('DPDP_2023') + '.</p></div>';
      [].forEach.call(document.querySelectorAll('[data-erase]'), function (b) {
        b.onclick = function () {
          modal('<h2>Erase ' + esc(b.dataset.name) + '?</h2><p>All of this client\'s records leave the app now and cannot be recovered from it. A sealed copy is kept, unreadable through the app, for the one-year period the DPDP Rules 2025 require, then destroyed automatically.</p><p class="note warn">Confirm the client was sent the 48-hour erasure notice.</p><label>Reason<input id="erWhy" value="Erasure request / retention period ended"></label><div class="row" style="margin-top:10px"><button class="btn danger" id="erYes">Erase</button><button class="btn" data-close>Cancel</button></div>', function () {
            $('erYes').onclick = async function () { if (await q(sb.rpc('erase_client', { cid: b.dataset.erase, why: val('erWhy') }))) { closeModal(); toast('Client erased'); viewAdmin('requests'); } };
          });
        };
      });
      [].forEach.call(document.querySelectorAll('[data-rs]'), function (b) { b.onclick = async function () { var id = b.dataset.rs, st = document.querySelector('[data-st="' + id + '"]').value; if (await q(sb.from('data_requests').update({ status: st, resolution: document.querySelector('[data-res="' + id + '"]').value, handled_by: S.me.id, resolved_at: st === 'closed' ? new Date().toISOString() : null }).eq('id', id))) toast('Saved'); }; });
    } else if (tab === 'retention') {
      var rs = await q(sb.from('retention_settings').select('*').single()); if (!rs) return;
      $('tab').innerHTML = '<div class="card"><h2>Retention rules</h2><dl class="kv">' +
        '<dt>Active programme</dt><dd>Kept while the client is enrolled (trial, active or paused).</dd>' +
        '<dt>After the programme ends</dt><dd>' + rs.inactive_months + ' months after the last activity, the daily check opens an erasure request. Send the client a ' + rs.notice_hours + '-hour notice, then erase.</dd>' +
        '<dt>Consent withdrawn</dt><dd>Processing stops at once. Health information leaves the app immediately; other records leave when the admin erases them.</dd>' +
        '<dt>Sealed copy after erasure</dt><dd>' + rs.legal_hold_days + ' days, unreadable through the app, then destroyed automatically (DPDP Rules 2025, Rule 8(3): personal data, traffic data and logs kept at least one year).</dd>' +
        '<dt>Audit log</dt><dd>' + rs.audit_log_days + ' days (DPDP Rules 2025, Rule 6: at least one year; CERT-In Directions 2022: at least 180 days).</dd>' +
        '<dt>Invoices and payments</dt><dd>When billing is added: 72 months from the annual-return due date if GST-registered (CGST Act, s.36).</dd>' +
        '<dt>Automatic check</dt><dd>Runs daily at 03:00 IST.</dd></dl><p class="fine" style="margin-top:8px">Periods are settings, to be reviewed by legal counsel before live use.</p></div>';
    } else {
      var a = await q(sb.from('audit_log').select('*').order('at', { ascending: false }).limit(200)); if (!a) return;
      $('tab').innerHTML = '<div class="card tw"><table><thead><tr><th>When</th><th>Who</th><th>Table</th><th>Action</th><th>Fields</th></tr></thead><tbody>' + a.map(function (x) { return '<tr><td>' + dtt(x.at) + '</td><td><small>' + esc(x.actor || 'system') + '</small></td><td>' + esc(x.table_name) + '</td><td>' + esc(x.action) + '</td><td><small>' + esc((x.changed_columns || []).join(', ')) + '</small></td></tr>'; }).join('') + '</tbody></table><p class="fine" style="margin-top:8px">Personal data tables log which fields changed, not their values. Coach decisions (targets, plans, recipes, consents, roles) keep the full before/after record. Keep logs at least one year (DPDP Rules, 2025, Rule 6).</p></div>';
    }
  }

  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { S.me = null; } });
  start();
})();
