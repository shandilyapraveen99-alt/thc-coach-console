/* Client app — core, sign-in, sign-up questionnaire, Today and logging. Every rule is enforced again in the database. */
(function () {
  'use strict';
  var C = window.THC_CONFIG, E = window.Engine, U = window.UI, $ = U.$, esc = U.esc, I = U.icon, val = U.val, num = U.num;
  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'thc-client-auth' } });
  var S = { user: null, me: null, target: null, activities: [], src: {} };
  var A = window.CA = { sb: sb, S: S, views: {} };

  var SLOTS = [['on_waking', 'On waking'], ['breakfast', 'Breakfast'], ['mid_morning', 'Mid-morning'], ['lunch', 'Lunch'], ['evening_snack', 'Evening snack'], ['dinner', 'Dinner'], ['before_bed', 'Before bed'], ['pre_workout', 'Pre-workout'], ['post_workout', 'Post-workout'], ['travel', 'Travel / on the go']];
  var SLOT = {}, ORDER = {}; SLOTS.forEach(function (s, i) { SLOT[s[0]] = s[1]; ORDER[s[0]] = i; });
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  var INT = { easy: ['Easy', 'pri'], moderate: ['Moderate', 'gold'], hard: ['Hard', 'red'] };

  function fail(e) { var m = (e && (e.message || e.error_description)) || 'Something went wrong'; U.toast(m, true); return null; }
  async function q(p) { var r = await p; if (r.error) { fail(r.error); return null; } return r.data == null ? true : r.data; }
  function on(sel, ev, fn, scope) { [].forEach.call((scope || document).querySelectorAll(sel), function (el) { el.addEventListener(ev, function (e) { fn(el, e); }); }); }
  function card(title, body, act, cls) { return '<div class="card ' + (cls || '') + '">' + (title ? '<div class="card-h"><h2>' + title + '</h2><span class="sp"></span>' + (act || '') + '</div>' : '') + body + '</div>'; }
  function foot(id, label) { return '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="' + id + '">' + (label || 'Save') + '</button></div>'; }
  function cite(id) { return S.src[id] ? '<span class="tip" title="' + esc(S.src[id]) + '">' + I('info', 's') + '</span>' : ''; }
  function today() { return U.istToday(); }
  function cid() { return S.me.client_id; }
  function dayIdx(d) { return (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; }
  function evName() { return String(S.me.event_label || 'event').replace(/\s*date$/i, '').toLowerCase() || 'event'; }
  function L(v) { return v == null ? '—' : (Math.round(v * 100) / 100).toString(); }
  function kc(r, s) { return Math.round(((r && r.per_serving && r.per_serving.kcal) || 0) * (s || 1)); }
  Object.assign(A, { q: q, fail: fail, on: on, card: card, foot: foot, cite: cite, today: today, cid: cid, dayIdx: dayIdx, evName: evName, L: L, kc: kc, SLOTS: SLOTS, SLOT: SLOT, ORDER: ORDER, DAYS: DAYS, INT: INT });

  /* ---------- gate ---------- */
  $('gMark').innerHTML = I('leaf', 'l');
  function gate(title, sub, body, bind) {
    $('app').classList.add('hidden'); $('gate').classList.remove('hidden'); window.scrollTo(0, 0);
    $('gTitle').textContent = title; $('gSub').textContent = sub || ''; $('gBody').innerHTML = body; if (bind) bind();
  }
  var DISC = '<p class="xs dim" style="margin-top:auto;padding-top:20px">General wellness coaching. Not medical advice, diagnosis or treatment.</p>';
  function signIn(msg) {
    gate('Get Lehenga Ready', 'Sign in to your plan.',
      '<form id="lf" class="stack"><label class="f">Email<input id="lE" type="email" required autocomplete="username"></label><label class="f">Password<input id="lP" type="password" required minlength="8" autocomplete="current-password"></label>' +
      '<button class="btn pri" type="submit">Sign in</button><p id="lM" class="sm" style="color:var(--red);min-height:18px" role="status">' + esc(msg || '') + '</p></form>' +
      '<div class="row" style="justify-content:center"><span class="sm mut">New here?</span><button class="btn ghost sm" id="toUp">Create an account</button></div>' + DISC, function () {
      $('toUp').onclick = signUp;
      $('lf').addEventListener('submit', async function (e) {
        e.preventDefault(); var b = e.submitter; b.disabled = true; $('lM').textContent = '';
        var r = await sb.auth.signInWithPassword({ email: $('lE').value.trim(), password: $('lP').value }); b.disabled = false;
        if (r.error) { $('lM').textContent = r.error.message === 'Invalid login credentials' ? 'Email or password is incorrect.' : r.error.message; return; }
        start();
      });
    });
  }
  function signUp() {
    gate('Create your account', 'Step 1 of 9', '<form id="uf" class="stack" autocomplete="on"><label class="f">Email<input id="uE" type="email" required autocomplete="email"></label>' +
      '<label class="f">Password<input id="uP" type="password" required minlength="10" maxlength="72" autocomplete="new-password"></label><label class="f">Confirm password<input id="uP2" type="password" required minlength="10" autocomplete="new-password"></label>' +
      '<input id="uW" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
      '<button class="btn pri" type="submit">Continue</button><p id="uM" class="sm" style="color:var(--red);min-height:18px" role="status"></p></form>' +
      '<div class="row" style="justify-content:center"><span class="sm mut">Already registered?</span><button class="btn ghost sm" id="toIn">Sign in</button></div>' + DISC, function () {
      $('toIn').onclick = function () { signIn(); };
      $('uf').addEventListener('submit', async function (e) {
        e.preventDefault(); $('uM').textContent = '';
        if ($('uP').value !== $('uP2').value) { $('uM').textContent = 'Passwords do not match.'; return; }
        var b = e.submitter; b.disabled = true;
        try {
          var r = await fetch(C.supabaseUrl + '/functions/v1/client-signup', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseKey }, body: JSON.stringify({ email: $('uE').value.trim(), password: $('uP').value, website: $('uW').value }) });
          var d = await r.json().catch(function () { return {}; });
          if (!r.ok) { $('uM').textContent = d.error || 'Could not create the account.'; b.disabled = false; return; }
          var s = await sb.auth.signInWithPassword({ email: $('uE').value.trim(), password: $('uP').value });
          if (s.error) { $('uM').textContent = s.error.message; b.disabled = false; return; }
          start();
        } catch (x) { $('uM').textContent = 'Network error. Try again.'; b.disabled = false; }
      });
    });
  }
  function setPassword() {
    gate('Set your password', 'Replace the temporary password.', '<form id="pf" class="stack"><label class="f">New password<input id="p1" type="password" required minlength="10" autocomplete="new-password"></label><label class="f">Confirm password<input id="p2" type="password" required minlength="10" autocomplete="new-password"></label>' +
      '<button class="btn pri" type="submit">Save password</button><p id="pM" class="sm" style="color:var(--red)"></p></form>', function () {
      $('pf').addEventListener('submit', async function (e) {
        e.preventDefault(); if ($('p1').value !== $('p2').value) { $('pM').textContent = 'Passwords do not match.'; return; }
        var r = await sb.auth.updateUser({ password: $('p1').value, data: { must_change_password: false } });
        if (r.error) { $('pM').textContent = r.error.message; return; }
        U.toast('Password saved'); start();
      });
    });
  }

  /* ---------- onboarding questionnaire (mirrors the registration form) ---------- */
  async function onboarding() {
    var r = await Promise.all([q(sb.from('programs').select('id, name, event_label').eq('active', true).order('name')), q(sb.from('consent_notices').select('*').in('purpose', ['coaching_core', 'health_disclosure']).order('published_at', { ascending: false }))]);
    var progs = r[0] || [], notices = r[1] || [], core = notices.find(function (n) { return n.purpose === 'coaching_core'; }), hn = notices.find(function (n) { return n.purpose === 'health_disclosure'; });
    var yn = [['false', 'No'], ['true', 'Yes']];
    function sel(id, opts, v, req) { return '<select id="' + id + '"' + (req ? ' required' : '') + '><option value=""></option>' + U.opt(opts, v) + '</select>'; }
    var STEPS = [
      ['About you', '<label class="f">Full name<input id="oName" required maxlength="120" autocomplete="name"></label><div class="grid g2"><label class="f">Phone<input id="oPhone" inputmode="tel" pattern="[0-9+ -]{8,16}" autocomplete="tel"></label><label class="f">WhatsApp<input id="oWa" inputmode="tel" pattern="[0-9+ -]{8,16}"></label></div>' +
        '<div class="grid g2"><label class="f">State<input id="oState"></label><label class="f">Country<input id="oCountry" value="India"></label></div>' +
        '<label class="f">Programme<select id="oProg">' + U.opt(progs.map(function (p) { return [p.id, p.name]; })) + '</select></label>' +
        '<div class="grid g2"><label class="f">Event date<input id="oEvent" type="date" min="' + today() + '"></label><label class="f">Final outfit fitting<input id="oFit" type="date" min="' + today() + '"></label></div><label class="f">Preferred start<input id="oStart" type="date" min="' + today() + '" value="' + today() + '"></label>'],
      ['Body & goal', '<div class="grid g2"><label class="f">Age<input id="oAge" type="number" min="18" max="100" required inputmode="numeric"></label><label class="f">Sex at birth' + sel('oSex', [['female', 'Female'], ['male', 'Male']], '', true) + '</label>' +
        '<label class="f">Height (cm)<input id="oH" type="number" step="0.1" min="120" max="230" required inputmode="decimal"></label><label class="f">Weight (kg)<input id="oW" type="number" step="0.1" min="30" max="250" required inputmode="decimal"></label></div>' +
        '<label class="f">Goal weight (kg)<input id="oGoal" type="number" step="0.1" min="30" max="250" inputmode="decimal"></label><div class="sm" style="font-weight:700">Measurements (inches)</div>' +
        '<div class="grid g3" style="grid-template-columns:repeat(3,1fr)">' + ['Chest', 'Waist', 'Hips', 'Thighs', 'Arms'].map(function (k) { return '<label class="f">' + k + '<input id="oM' + k + '" type="number" step="0.1" min="5" max="80" inputmode="decimal"></label>'; }).join('') + '</div>' +
        '<label class="f">Weight history<textarea id="oHist" rows="2" placeholder="Highest, lowest, recent changes"></textarea></label>'],
      ['Lifestyle', '<label class="f">Daily activity' + sel('oAct', [['sedentary', 'Mostly sitting'], ['moderate', 'On my feet part of the day'], ['heavy', 'Physically demanding']], '', true) + '</label>' +
        '<div class="grid g2"><label class="f">Occupation<input id="oOcc"></label><label class="f">Working hours<input id="oHours" placeholder="e.g. 10–7"></label>' +
        '<label class="f">Stress' + sel('oStress', [['low', 'Low'], ['moderate', 'Moderate'], ['high', 'High'], ['very_high', 'Very high']]) + '</label><label class="f">Motivation (1–10)<input id="oMot" type="number" min="1" max="10"></label>' +
        '<label class="f">Water (L/day)<input id="oWater" type="number" step="0.1" min="0" max="10"></label><label class="f">Sleep (h/night)<input id="oSleep" type="number" step="0.5" min="0" max="24"></label>' +
        '<label class="f">Alcohol<input id="oAlc" placeholder="Never / occasionally / weekly"></label><label class="f">Smoking<input id="oSmoke"></label></div><label class="f">What would success look like?<input id="oGoalTxt"></label>'],
      ['Food', '<div class="grid g2"><label class="f">Food preference' + sel('oDiet', [['veg', 'Vegetarian'], ['egg', 'Eggetarian'], ['nonveg', 'Non-vegetarian'], ['vegan', 'Vegan'], ['jain', 'Jain'], ['halal', 'Halal']], '', true) + '</label><label class="f">Meals per day<input id="oMeals" type="number" min="1" max="10"></label></div>' +
        '<label class="f">Favourite foods<textarea id="oFav" rows="2"></textarea></label><label class="f">Foods you dislike<textarea id="oLeast" rows="2"></textarea></label><label class="f">Cravings<input id="oCrave"></label><label class="f">Diets tried before<input id="oPrev"></label>' +
        '<div class="sm" style="font-weight:700">A typical day</div>' + SLOTS.slice(0, 7).map(function (s) { return '<label class="f">' + s[1] + '<input data-routine="' + s[0] + '"></label>'; }).join('')],
      ['Exercise', '<div class="grid g2"><label class="f">Exercising now?' + sel('oEx', yn) + '</label><label class="f">Days per week<input id="oExDays" type="number" min="0" max="7"></label><label class="f">Where<input id="oExWhere" placeholder="Home / gym / park"></label><label class="f">Preferred time<input id="oExTime"></label></div>' +
        '<label class="f">Weight-training experience<input id="oExExp"></label><label class="f">Supplements you use<input id="oSupp"></label>'],
      ['Safety check', '<label class="f">I am 18 or older' + sel('sAdult', [['true', 'Yes'], ['false', 'No']], '', true) + '</label>' +
        '<label class="f">Pregnant or breastfeeding' + sel('sPreg', [['no', 'No'], ['yes', 'Yes'], ['possibly', 'Possibly'], ['prefer_not_to_say', 'Prefer not to say']], '', true) + '</label>' +
        '<label class="f">A condition under a doctor\'s treatment' + sel('sCond', yn, '', true) + '</label><label class="f">Taking prescribed medication' + sel('sMed', yn, '', true) + '</label>' +
        '<label class="f">A current injury or pain' + sel('sInj', yn, '', true) + '</label><label class="f">History of an eating disorder' + sel('sEd', [['no', 'No'], ['yes', 'Yes'], ['prefer_not_to_say', 'Prefer not to say']], '', true) + '</label>' +
        '<label class="f">Surgery or hospital stay in the last 6 months' + sel('sSurg', yn, '', true) + '</label>'],
      ['Health details', '<div class="row nw" style="align-items:flex-start"><input type="checkbox" id="hOn" style="margin-top:3px"><label for="hOn" class="sm"><b>Share health details with my coach (optional)</b></label></div>' +
        '<div class="notice hidden" id="hNotice">' + esc(hn ? hn.body : '') + '</div><div id="hForm" class="stack hidden">' +
        '<div class="grid g2"><label class="f">Periods regular' + sel('h_periods_regular', ['Yes', 'No', 'Not sure', 'I do not currently get periods']) + '</label><label class="f">Flow' + sel('h_flow', ['Light', 'Moderate', 'Heavy', 'It changes', 'Not sure']) + '</label>' +
        '<label class="f">Cycle length (days)<input id="h_cycle_length_days" type="number" min="10" max="120"></label><label class="f">Bleeding days<input id="h_bleeding_days" type="number" min="0" max="20"></label></div>' +
        '<label class="f">Diagnosed with<div class="chips">' + ['PCOS', 'Endometriosis', 'Thyroid condition', 'Anaemia', 'Other'].map(function (d) { return '<label class="pill" style="padding:7px 11px;cursor:pointer"><input type="checkbox" data-dx value="' + d + '"> ' + d + '</label>'; }).join('') + '</div></label>' +
        ['current_condition|Current condition', 'medication|Medication', 'doctor_restrictions|Doctor\'s restrictions', 'current_injury|Current injury', 'food_allergies|Food allergies', 'lactose_intolerant|Lactose intolerant', 'gluten_intolerant|Gluten intolerant'].map(function (x) { var a = x.split('|'); return '<label class="f">' + a[1] + '<input id="h_' + a[0] + '"></label>'; }).join('') + '</div>'],
      ['Consent', '<div class="notice">' + esc(core ? core.body : '') + '</div><label class="row nw sm" style="font-weight:650;align-items:flex-start"><input type="checkbox" id="cOk" style="margin-top:3px"> I am 18 or older and agree to this notice (version ' + esc(core ? core.version : '') + ')</label>']
    ];
    var cur = 0;
    gate('Tell us about you', '', '<div class="obar"><b id="obB"></b></div><div id="obS"></div><div class="row" style="margin-top:6px"><button class="btn" id="obBack">' + I('chevl', 's') + 'Back</button><span class="sp"></span><button class="btn pri" id="obNext">Continue</button></div><p id="obM" class="sm" style="color:var(--red)"></p>' +
      '<button class="btn ghost sm" id="obOut" style="align-self:center">Sign out</button>', function () {
      $('obS').innerHTML = STEPS.map(function (s, i) { return '<div data-ob="' + i + '" class="stack hidden">' + s[1] + '</div>'; }).join('');
      $('hOn').onchange = function () { $('hNotice').classList.toggle('hidden', !this.checked); $('hForm').classList.toggle('hidden', !this.checked); };
      $('obOut').onclick = signOut;
      function show(i) {
        cur = i; [].forEach.call(document.querySelectorAll('[data-ob]'), function (p) { p.classList.toggle('hidden', +p.dataset.ob !== i); });
        $('gTitle').textContent = STEPS[i][0]; $('gSub').textContent = 'Step ' + (i + 2) + ' of ' + (STEPS.length + 1);
        $('obB').style.width = ((i + 2) / (STEPS.length + 1) * 100) + '%';
        $('obBack').style.visibility = i ? 'visible' : 'hidden'; $('obNext').textContent = i === STEPS.length - 1 ? 'Submit' : 'Continue'; window.scrollTo(0, 0);
      }
      function valid(i) { var bad = [].find.call(document.querySelectorAll('[data-ob="' + i + '"] input,[data-ob="' + i + '"] select,[data-ob="' + i + '"] textarea'), function (el) { return !el.checkValidity(); }); if (bad) { bad.reportValidity(); return false; } return true; }
      $('obBack').onclick = function () { show(cur - 1); };
      $('obNext').onclick = async function () {
        $('obM').textContent = '';
        if (!valid(cur)) return;
        if (cur === 5 && val('sAdult') !== 'true') { $('obM').textContent = 'The programme is for adults (18+) only.'; return; }
        if (cur < STEPS.length - 1) return show(cur + 1);
        if (!$('cOk').checked) { $('obM').textContent = 'Agree to the notice to continue.'; return; }
        this.disabled = true; var ok = await submit(); this.disabled = false; if (ok) start();
      };
      show(0);
    });
    async function submit() {
      var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
      var routine = {}; [].forEach.call(document.querySelectorAll('[data-routine]'), function (el) { if (el.value.trim()) routine[el.dataset.routine] = el.value.trim(); });
      var b = function (id) { return val(id) === 'true'; };
      var p = {
        full_name: val('oName'), phone: val('oPhone'), whatsapp: val('oWa'), program_id: val('oProg'), event_date: val('oEvent'), fitting_date: val('oFit'), goal_weight_kg: num('oGoal'), consent_core: true,
        intake: { age_years: num('oAge'), sex: val('oSex'), height_cm: num('oH'), weight_kg: num('oW'), state: val('oState'), country: val('oCountry'), preferred_start: val('oStart'), weight_history: val('oHist'),
          occupation: val('oOcc'), working_hours: val('oHours'), activity_level: val('oAct'), long_term_goal: val('oGoalTxt'), motivation_score: num('oMot'), stress_level: val('oStress'), water_l: num('oWater'), sleep_h: num('oSleep'),
          alcohol: val('oAlc'), smoking: val('oSmoke'), diet_pref: val('oDiet'), favourite_foods: val('oFav'), least_favourite_foods: val('oLeast'), meals_per_day: num('oMeals'), food_cravings: val('oCrave'), previous_diets: val('oPrev'),
          current_routine: routine, exercises_now: val('oEx') == null ? null : b('oEx'), exercise: { days_per_week: num('oExDays'), place: val('oExWhere'), time: val('oExTime'), weight_training: val('oExExp') }, supplements: { using: val('oSupp') } },
        measure: { chest_cm: cm('oMChest'), waist_cm: cm('oMWaist'), hips_cm: cm('oMHips'), thighs_cm: cm('oMThighs'), arms_cm: cm('oMArms') },
        safety: { confirmed_adult: b('sAdult'), pregnant_or_breastfeeding: val('sPreg'), condition_under_treatment: b('sCond'), takes_prescribed_medication: b('sMed'), current_injury_or_pain: b('sInj'), eating_disorder_history: val('sEd'), recent_surgery_or_hospitalisation: b('sSurg') },
        consent_health: $('hOn').checked
      };
      if (p.consent_health) {
        p.health = { diagnosed: [].map.call(document.querySelectorAll('[data-dx]:checked'), function (x) { return x.value; }) };
        ['periods_regular', 'flow', 'current_condition', 'medication', 'doctor_restrictions', 'current_injury', 'food_allergies', 'lactose_intolerant', 'gluten_intolerant'].forEach(function (k) { p.health[k] = val('h_' + k); });
        ['cycle_length_days', 'bleeding_days'].forEach(function (k) { p.health[k] = num('h_' + k); });
      }
      var r = await sb.rpc('complete_signup', { p: p });
      if (r.error) { $('obM').textContent = r.error.message; return false; }
      U.toast('Welcome aboard'); return true;
    }
  }

  async function signOut() { await sb.auth.signOut(); location.hash = ''; location.reload(); }
  A.signOut = signOut;

  async function start() {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return signIn();
    var u = (await sb.auth.getUser()).data.user; S.user = u;
    if (!u) return signIn();
    if (u.user_metadata && u.user_metadata.must_change_password) return setPassword();
    var me = await q(sb.rpc('my_client'));
    if (!me || !me.length) {
      var pr = await sb.from('profiles').select('role').eq('id', u.id).maybeSingle();
      if (pr.data && pr.data.role !== 'client') return gate('Staff account', 'Use the coach console.', '<a class="btn pri" href="../">Open coach console</a><button class="btn" id="xo">Sign out</button>', function () { $('xo').onclick = signOut; });
      return onboarding();
    }
    S.me = me[0];
    var cons = await q(sb.from('consents').select('id').eq('client_id', cid()).eq('purpose', 'coaching_core').is('withdrawn_at', null));
    if (!cons || !cons.length) return consentGate();
    var r = await Promise.all([q(sb.from('targets').select('*').eq('client_id', cid()).order('created_at', { ascending: false }).limit(1)), q(sb.from('activities').select('*').eq('active', true).order('sort')), q(sb.from('sources').select('id, citation'))]);
    S.target = (r[0] || [])[0] || null; S.activities = r[1] || []; S.src = {}; (r[2] || []).forEach(function (x) { S.src[x.id] = x.citation; });
    $('gate').classList.add('hidden'); $('app').classList.remove('hidden');
    $('cAv').innerHTML = U.av(S.me.full_name);
    $('cMsg').innerHTML = I('chat') + '<span class="nb hidden" id="cMsgN"></span>';
    $('tabbar').innerHTML = [['today', 'home', 'Today'], ['plan', 'utensils', 'Plan'], ['progress', 'trend', 'Progress'], ['community', 'users', 'Community'], ['shop', 'store', 'Shop']].map(function (t) { return '<a href="#/' + t[0] + '" data-t="' + t[0] + '">' + I(t[1]) + t[2] + '</a>'; }).join('');
    unread(); route();
  }
  async function consentGate() {
    var n = (await q(sb.from('consent_notices').select('*').eq('purpose', 'coaching_core').order('published_at', { ascending: false }).limit(1)) || [])[0];
    gate('Before we begin', 'How your information is used.', '<div class="notice">' + esc(n ? n.body : '') + '</div>' +
      '<label class="row nw sm" style="font-weight:600"><input type="checkbox" id="cOk"> I am 18 or older and agree (version ' + esc(n ? n.version : '') + ')</label>' +
      '<button class="btn pri" id="cGo" disabled>Agree and continue</button><button class="btn ghost" id="cOut">Sign out</button>', function () {
      $('cOk').onchange = function () { $('cGo').disabled = !this.checked; };
      $('cGo').onclick = async function () { if (await q(sb.from('consents').insert({ client_id: cid(), notice_id: n.id, purpose: 'coaching_core', method: 'in_app' }))) start(); };
      $('cOut').onclick = signOut;
    });
  }
  async function unread() {
    var r = await sb.from('messages').select('id', { count: 'exact', head: true }).eq('client_id', cid()).eq('from_staff', true).is('read_at', null);
    var n = r.count || 0, el = $('cMsgN'); if (!el) return; el.textContent = n; el.classList.toggle('hidden', !n);
  }
  A.unread = unread;
  window.addEventListener('hashchange', function () { if (S.me) route(); });

  var TITLES = { today: null, plan: 'Your plan', progress: 'Progress', community: 'Community', shop: 'Shop', me: 'Me', messages: 'Your coach' };
  async function route() {
    U.close(); var h = location.hash.replace(/^#\/?/, '').split('/'), v = h[0] || 'today';
    [].forEach.call(document.querySelectorAll('[data-t]'), function (a) { a.classList.toggle('on', a.dataset.t === v); });
    var hr = +new Date(Date.now() + 330 * 60000).toISOString().slice(11, 13), first = String(S.me.full_name || '').split(' ')[0];
    $('cDate').textContent = new Date(Date.now() + 330 * 60000).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    $('cHi').textContent = TITLES[v] || ((hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + ', ' + first);
    $('main').innerHTML = '<div class="empty">' + I('clock', 'l') + '</div>'; window.scrollTo(0, 0);
    var f = { today: vToday }[v] || A.views[v] || vToday;
    try { await f(h[1]); } catch (e) { fail(e); }
  }
  A.route = route;

  /* ---------- shared loaders ---------- */
  async function weekPlan(ws) {
    var p = (await q(sb.from('plans').select('*').eq('client_id', cid()).eq('week_start', ws).eq('status', 'published').order('published_at', { ascending: false }).limit(1)) || [])[0];
    if (!p) return null;
    var r = await Promise.all([q(sb.from('plan_meals').select('*, recipes(id, name, per_serving)').eq('plan_id', p.id)), q(sb.from('plan_sessions').select('*, activities(display_name, met)').eq('plan_id', p.id).order('position'))]);
    var meals = r[0] || [], sessions = r[1] || [], alt = [], AM = {};
    meals.forEach(function (m) { alt = alt.concat(m.alternative_recipe_ids || []); });
    if (alt.length) (await q(sb.from('recipes').select('id, name, per_serving').in('id', alt.filter(function (v, i, a) { return a.indexOf(v) === i; }))) || []).forEach(function (x) { AM[x.id] = x; });
    meals.sort(function (a, b) { return ORDER[a.slot] - ORDER[b.slot]; });
    return { p: p, meals: meals, sessions: sessions, alt: AM };
  }
  A.weekPlan = weekPlan;
  async function currentKg() { var m = await q(sb.from('measurements').select('weight_kg').eq('client_id', cid()).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1)); return m && m[0] ? +m[0].weight_kg : null; }
  A.currentKg = currentKg;

  /* ---------- Today ---------- */
  async function vToday() {
    var t = today(), ws = U.monday(t), di = dayIdx(t);
    var r = await Promise.all([
      weekPlan(ws),
      q(sb.from('meal_logs').select('*, recipes(name)').eq('client_id', cid()).gte('eaten_at', t + 'T00:00:00+05:30').lt('eaten_at', U.addDays(t, 1) + 'T00:00:00+05:30').order('eaten_at')),
      q(sb.from('movement_logs').select('*, activities(display_name)').eq('client_id', cid()).eq('performed_on', t)),
      sb.from('daily_checkins').select('*').eq('client_id', cid()).eq('day', t).maybeSingle(),
      q(sb.from('pauses').select('*').eq('client_id', cid()).lte('starts_on', t).gte('ends_on', t)),
      q(sb.from('messages').select('*').eq('client_id', cid()).eq('from_staff', true).order('created_at', { ascending: false }).limit(1))
    ]);
    var wp = r[0], logs = r[1] || [], mv = r[2] || [], ck = r[3].data || {}, pause = (r[4] || [])[0], msg = (r[5] || [])[0], tg = S.target || {};
    var todayMeals = wp ? wp.meals.filter(function (m) { return m.day_index === di && m.slot !== 'travel'; }) : [];
    var travel = wp ? wp.meals.filter(function (m) { return m.slot === 'travel' && m.day_index === di; }) : [];
    var sess = wp ? wp.sessions.filter(function (x) { return x.day_index === di; }) : [];
    var eaten = logs.reduce(function (s, l) { return s + (+l.kcal_est || 0); }, 0), prot = logs.reduce(function (s, l) { return s + (+l.protein_est || 0); }, 0);
    var mins = mv.reduce(function (s, x) { return s + (x.minutes || 0); }, 0), burn = mv.reduce(function (s, x) { return s + (+(x.kcal_user != null ? x.kcal_user : x.kcal_gross_est) || 0); }, 0), steps = mv.reduce(function (s, x) { return s + (x.steps || 0); }, 0);
    var me = S.me, h = '';
    if (pause) h += '<div class="alert gold">' + I('pause', 's') + 'On a break until ' + U.dt(pause.ends_on) + '</div>';
    if (me.event_date) {
      var left = Math.max(0, Math.round((new Date(me.event_date) - new Date(t)) / 864e5)), tot = me.start_date ? Math.max(1, Math.round((new Date(me.event_date) - new Date(me.start_date)) / 864e5)) : null;
      h += '<a class="hero" href="#/progress/calendar"><div class="big">' + left + '</div><div style="flex:1"><div style="font-weight:800;font-size:16px">days to your ' + esc(evName()) + '</div><div class="sub">' + U.dt(me.event_date) + '</div>' +
        (tot ? '<div class="jbar"><b style="width:' + Math.min(100, Math.max(0, (tot - left) / tot * 100)) + '%"></b></div>' : '') + '</div></a>';
    }
    var pct = tg.kcal ? eaten / tg.kcal * 100 : 0;
    h += card('', '<div class="fuel">' + U.ring(pct, pct > 105 ? '#E29A2E' : '#0E6B5C', '<b>' + U.n0(eaten) + '</b><small>' + (tg.kcal ? 'of ' + U.n0(tg.kcal) : 'kcal') + '</small>').replace('class="ring"', 'class="ring xl"') +
      '<div class="stats"><div><div class="row sm"><span class="mut">Protein</span><span class="sp"></span><b>' + U.n0(prot) + (tg.protein_g ? ' / ' + tg.protein_g : '') + ' g</b></div><div class="mbar"><b style="width:' + (tg.protein_g ? Math.min(100, prot / tg.protein_g * 100) : 0) + '%;background:var(--blue)"></b></div></div>' +
      '<div><div class="row sm"><span class="mut">Active</span><span class="sp"></span><b>' + mins + ' min</b></div><div class="mbar"><b style="width:' + Math.min(100, mins / 30 * 100) + '%;background:var(--gold)"></b></div></div>' +
      '<div class="sm mut">' + (tg.kcal ? (eaten <= tg.kcal ? U.n0(tg.kcal - eaten) + ' kcal left' : U.n0(eaten - tg.kcal) + ' kcal over') : '') + '</div></div></div>');
    h += '<div class="quick"><button id="qSnap">' + I('camera') + 'Snap meal</button><button id="qMove">' + I('activity') + 'Workout</button><button id="qWeigh">' + I('scale') + 'Weigh-in</button><a href="#/messages">' + I('chat') + 'Coach</a></div>';
    if (msg && !msg.read_at) h += '<a class="card msgprev" href="#/messages"><div class="row nw">' + U.av(me.coach_name || 'Coach') + '<div class="sp"><b>' + esc(me.coach_name || 'Your coach') + '</b><div class="sm mut clamp2">' + esc(msg.body) + '</div></div><span class="pill pri">New</span></div></a>';
    if (wp) {
      h += card('Meals', todayMeals.length ? todayMeals.map(function (m) {
        var l = logs.slice().reverse().find(function (x) { return x.plan_meal_id === m.id; }), mine = l && l.recorded_by === S.user.id;
        var st = !l ? null : l.adherence === 'skipped' ? ['Skipped', 'red', 'x'] : l.adherence === 'swapped' ? ['Swapped', 'blue', 'copy'] : ['Done', 'pri', 'check'];
        var name = l && l.adherence === 'swapped' && wp.alt[l.recipe_id] ? wp.alt[l.recipe_id].name : m.recipes.name;
        return '<div class="mc' + (l ? ' done' : '') + '"><span class="st ' + (st ? 'tone-' + st[1] : 'idle') + '">' + I(st ? st[2] : 'clock', 's') + '</span><div class="sp"><div class="slot">' + esc(SLOT[m.slot]) + '</div><div class="nm" data-rec="' + m.recipe_id + '" data-sv="' + m.servings + '">' + esc(name) + '</div>' +
          '<div class="xs dim">' + (+m.servings !== 1 ? m.servings + ' servings · ' : '') + U.n0(kc(m.recipes, m.servings)) + ' kcal' + (m.note ? ' · ' + esc(m.note) : '') + '</div>' +
          (!l ? '<div class="acts"><button class="btn pri" data-done="' + m.id + '">' + I('check', 's') + 'Ate it</button>' + (m.alternative_recipe_ids.length ? '<button class="btn" data-swap="' + m.id + '">' + m.alternative_recipe_ids.length + ' options</button>' : '') + '<button class="btn ghost" data-skip="' + m.id + '">Skip</button></div>'
            : '<div class="acts"><span class="pill ' + st[1] + '">' + st[0] + '</span>' + (mine ? '<button class="btn ghost" data-undo="' + l.id + '">Undo</button>' : '') + '</div>') + '</div></div>';
      }).join('') : '<div class="empty sm">No meals planned today</div>', '<button class="btn sm" id="addFood">' + I('plus', 's') + 'Other food</button>');
      if (travel.length) h += card('Travelling today?', travel.map(function (m) { return '<div class="mc"><span class="st tone-blue">' + I('plane', 's') + '</span><div class="sp"><div class="nm" data-rec="' + m.recipe_id + '" data-sv="' + m.servings + '">' + esc(m.recipes.name) + '</div><div class="xs dim">' + U.n0(kc(m.recipes, m.servings)) + ' kcal' + (m.note ? ' · ' + esc(m.note) : '') + '</div></div><button class="btn sm" data-travel="' + m.id + '">' + I('check', 's') + 'Ate this</button></div>'; }).join(''));
      h += card('Workout', sess.length ? sess.map(function (x) {
        var lg = mv.find(function (m) { return m.plan_session_id === x.id; }), it = INT[x.intensity];
        return '<div class="mc' + (lg ? ' done' : '') + '"><span class="st ' + (lg ? 'tone-pri' : 'idle') + '">' + I(lg ? 'check' : 'activity', 's') + '</span><div class="sp"><div class="nm">' + esc(x.title) + '</div><div class="xs dim">' + (x.minutes ? x.minutes + ' min' : '') + (it ? ' · ' + it[0] : '') + '</div>' + (x.details ? '<div class="sm mut" style="white-space:pre-wrap;margin-top:4px">' + esc(x.details) + '</div>' : '') +
          '<div class="acts">' + (lg ? '<span class="pill pri">Done · ' + (lg.minutes || 0) + ' min</span>' : '<button class="btn pri" data-sess="' + x.id + '">' + I('check', 's') + 'Done</button>') + '</div></div></div>';
      }).join('') : '<div class="empty sm">Rest day</div>');
      if (wp.p.coach_note) h += card('From your coach', '<div style="white-space:pre-wrap">' + esc(wp.p.coach_note) + '</div>');
    } else {
      h += card('Meals', '<div class="empty">' + I('utensils', 'l') + 'Your coach is preparing your plan</div>', '<button class="btn sm" id="addFood">' + I('plus', 's') + 'Log food</button>');
    }
    var extra = logs.filter(function (l) { return !l.plan_meal_id; });
    if (extra.length) h += card('Also eaten', extra.map(function (l) { return '<div class="mc"><span class="st tone-gold">' + I(l.source === 'photo' ? 'camera' : 'utensils', 's') + '</span><div class="sp"><div class="slot">' + esc(SLOT[l.slot] || '') + '</div><div class="nm">' + esc(l.recipes ? l.recipes.name : l.description || (l.items || []).map(function (i) { return i.name; }).join(', ')) + '</div><div class="xs dim">' + (l.kcal_est != null ? U.n0(l.kcal_est) + ' kcal' : '') + (l.protein_est ? ' · ' + U.n0(l.protein_est) + ' g protein' : '') + '</div></div>' + (l.recorded_by === S.user.id ? '<button class="btn ghost sm ic" data-undo="' + l.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>'; }).join(''));
    var w = ck.water_l != null ? +ck.water_l : 0, wt = tg.water_l || 2.5;
    h += card('Check-in', '<div class="stack"><div class="row"><span style="color:var(--blue)">' + I('drop') + '</span><b>Water</b><span class="sp"></span><div class="stepper"><button class="btn sm ic" data-w="-0.25" aria-label="Less">−</button><b id="wv">' + L(w) + ' L</b><button class="btn sm ic" data-w="0.25" aria-label="More">+</button></div></div>' +
      '<div class="glasses" id="gl"></div>' +
      '<div class="row"><span style="color:var(--blue)">' + I('moon') + '</span><b>Sleep last night</b><span class="sp"></span><div class="stepper"><button class="btn sm ic" data-s="-0.5" aria-label="Less">−</button><b id="sv">' + (ck.sleep_h != null ? U.n1(ck.sleep_h) : '—') + ' h</b><button class="btn sm ic" data-s="0.5" aria-label="More">+</button></div></div>' +
      A.scaleRow('energy', ck.energy) + A.scaleRow('mood', ck.mood) + A.scaleRow('hunger', ck.hunger) +
      '<button class="btn pri" id="ckGo">Save check-in</button></div>', ck.created_at ? '<span class="pill pri">' + I('check', 's') + 'Saved</span>' : '');
    h += card('Movement', '<div class="mstats" style="grid-template-columns:repeat(3,1fr)"><div><b>' + mins + '</b><span>minutes</span></div><div><b>' + U.n0(burn) + '</b><span>kcal</span></div><div><b>' + (steps ? U.n0(steps) : '—') + '</b><span>steps</span></div></div>' +
      (mv.length ? '<div class="feed" style="margin-top:8px">' + mv.map(function (l) { return '<div class="it"><span class="sp sm">' + esc(l.activities ? l.activities.display_name : (l.custom_activity || 'Steps')) + '</span><span class="xs dim">' + (l.minutes ? l.minutes + ' min' : '') + (l.steps ? ' ' + U.n0(l.steps) + ' steps' : '') + '</span>' + (l.recorded_by === S.user.id ? '<button class="btn ghost sm ic" data-mdel="' + l.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>'; }).join('') + '</div>' : ''),
      '<button class="btn sm" id="mvAdd">' + I('plus', 's') + 'Log</button>');
    $('main').innerHTML = h;

    var ckv = { water_l: ck.water_l != null ? +ck.water_l : null, sleep_h: ck.sleep_h != null ? +ck.sleep_h : null, energy: ck.energy, mood: ck.mood, hunger: ck.hunger };
    function glasses() { var n = Math.round((ckv.water_l || 0) / 0.25), m = Math.max(Math.round(wt / 0.25), n); $('gl').innerHTML = Array.apply(null, Array(m)).map(function (_, i) { return '<i class="' + (i < n ? 'f' : '') + '"></i>'; }).join(''); }
    glasses();
    on('[data-w]', 'click', function (b) { ckv.water_l = Math.max(0, Math.min(10, (ckv.water_l || 0) + +b.dataset.w)); $('wv').textContent = L(ckv.water_l) + ' L'; glasses(); });
    on('[data-s]', 'click', function (b) { ckv.sleep_h = ckv.sleep_h == null ? 7 : Math.max(0, Math.min(14, ckv.sleep_h + +b.dataset.s)); $('sv').textContent = U.n1(ckv.sleep_h) + ' h'; });
    A.bindScales(ckv);
    $('ckGo').onclick = async function () { if (await q(sb.from('daily_checkins').upsert(Object.assign({ client_id: cid(), day: t }, ckv), { onConflict: 'client_id,day' }))) { U.toast('Check-in saved'); vToday(); } };
    var mm = function (id) { return wp.meals.find(function (m) { return m.id === id; }); };
    async function logMeal(m, ad, rid) { if (await q(sb.from('meal_logs').insert({ client_id: cid(), eaten_at: new Date().toISOString(), slot: m.slot === 'travel' ? null : m.slot, plan_meal_id: m.id, recipe_id: ad === 'skipped' ? null : rid || m.recipe_id, servings: m.servings, adherence: ad, source: 'plan' }))) { U.close(); U.toast(ad === 'skipped' ? 'Skipped' : 'Logged'); vToday(); } }
    on('[data-done]', 'click', function (b) { logMeal(mm(b.dataset.done), 'as_planned'); });
    on('[data-travel]', 'click', function (b) { logMeal(mm(b.dataset.travel), 'as_planned'); });
    on('[data-skip]', 'click', function (b) { logMeal(mm(b.dataset.skip), 'skipped'); });
    on('[data-swap]', 'click', function (b) {
      var m = mm(b.dataset.swap);
      var pp = function (r) { return Math.round(((r.per_serving || {}).protein_g || 0) * m.servings); };
      U.open(U.dhead('Choose your ' + SLOT[m.slot].toLowerCase()) + '<div class="fitem" style="background:var(--pri-50);border-color:var(--pri-100)"><div class="sp"><div class="xs dim">Planned</div><b>' + esc(m.recipes.name) + '</b></div><span class="sm"><b>' + U.n0(kc(m.recipes, m.servings)) + '</b> kcal · ' + pp(m.recipes) + ' g P</span></div>' +
        '<div class="sm mut">Options approved by your coach, with similar calories and protein.</div><div class="res">' + m.alternative_recipe_ids.map(function (id) { var a = wp.alt[id]; return a ? '<button data-alt="' + id + '"><span class="sp"><b>' + esc(a.name) + '</b></span><span class="sm" style="text-align:right"><b>' + U.n0(kc(a, m.servings)) + '</b> kcal<div class="xs dim">' + pp(a) + ' g protein</div></span></button>' : ''; }).join('') + '</div>' +
        '<div class="row"><button class="btn ghost sm" data-viewrec="' + m.recipe_id + '">View planned recipe</button></div>', {}, function () {
        on('[data-viewrec]', 'click', function (x) { A.recipeSheet(x.dataset.viewrec, m.servings); }, $('layer'));
        on('[data-alt]', 'click', function (x) { logMeal(m, 'swapped', x.dataset.alt); }, $('layer'));
      });
    });
    on('[data-undo]', 'click', async function (b) { if (await q(sb.from('meal_logs').delete().eq('id', b.dataset.undo))) vToday(); });
    on('[data-mdel]', 'click', async function (b) { if (await q(sb.from('movement_logs').delete().eq('id', b.dataset.mdel))) vToday(); });
    on('[data-rec]', 'click', function (el) { A.recipeSheet(el.dataset.rec, +el.dataset.sv); });
    on('[data-sess]', 'click', function (b) { workoutDrawer(wp.sessions.find(function (x) { return x.id === b.dataset.sess; }), vToday); });
    $('addFood').onclick = function () { mealDrawer(!!wp, vToday); };
    $('qSnap').onclick = function () { mealDrawer(!!wp, vToday, true); };
    $('qMove').onclick = $('mvAdd').onclick = function () { workoutDrawer(null, vToday); };
    $('qWeigh').onclick = function () { A.weighDrawer(vToday); };
  }

  /* check-in scales with meanings */
  var SCALE = {
    energy: ['Energy', ['Drained', 'Low', 'Steady', 'Good', 'Energised']],
    mood: ['Mood', ['Very low', 'Low', 'Okay', 'Good', 'Great']],
    hunger: ['Hunger', ['Not hungry', 'Light', 'Comfortable', 'Hungry', 'Very hungry']]
  };
  A.SCALE = SCALE;
  A.scaleRow = function (key, v) {
    var s = SCALE[key];
    return '<div><div class="row sm" style="font-weight:700;margin-bottom:6px">' + s[0] + '<span class="sp"></span><span class="mut" data-lab="' + key + '">' + (v ? s[1][v - 1] : '') + '</span></div><div class="scale5">' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-sc="' + key + '" data-v="' + n + '" class="' + (v === n ? 'on' : '') + '" title="' + s[1][n - 1] + '">' + n + '</button>'; }).join('') + '</div><div class="lbl5"><span>' + s[1][0] + '</span><span>' + s[1][4] + '</span></div></div>';
  };
  A.bindScales = function (obj) {
    on('[data-sc]', 'click', function (b) { obj[b.dataset.sc] = +b.dataset.v; [].forEach.call(b.parentNode.children, function (x) { x.classList.toggle('on', x === b); }); var lab = document.querySelector('[data-lab="' + b.dataset.sc + '"]'); if (lab) lab.textContent = SCALE[b.dataset.sc][1][+b.dataset.v - 1]; });
  };

  /* ---------- meal logging: photo, food search or own estimate ---------- */
  async function searchFoods(s) {
    s = String(s || '').replace(/[%,()_.]/g, ' ').trim(); if (s.length < 2) return [];
    var res = await q(sb.from('foods').select('id, name, local_names, kcal, protein_g, source_id').or('name.ilike.%' + s + '%,local_names.ilike.%' + s + '%').limit(25)) || [];
    res.sort(function (a, b) { return (a.source_id === 'IFCT_2017' ? 0 : 1) - (b.source_id === 'IFCT_2017' ? 0 : 1) || a.name.length - b.name.length; });
    return res;
  }
  function shrink(file) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Could not read the photo')); };
      img.src = url;
    });
  }
  async function mealDrawer(hasPlan, done, camera) {
    var hr = new Date().getHours(), slot = hr < 10 ? 'breakfast' : hr < 12 ? 'mid_morning' : hr < 15 ? 'lunch' : hr < 19 ? 'evening_snack' : 'dinner';
    var items = [], source = 'manual';
    U.open(U.dhead('Log a meal') + '<label class="f">Meal<select id="fS">' + U.opt(SLOTS.filter(function (s) { return s[0] !== 'travel'; }), slot) + '</select></label>' +
      '<div class="snap"><input type="file" id="fPic" accept="image/*" capture="environment" class="hidden"><button class="btn pri" id="fCam">' + I('camera', 's') + 'Take a photo</button><button class="btn" id="fGal">Choose photo</button></div>' +
      '<img id="fPrev" class="hidden snapimg" alt="Meal photo"><div id="fAi" class="sm mut"></div>' +
      '<div id="fItems" class="stack"></div>' +
      '<label class="search" style="max-width:none">' + I('search', 's') + '<input id="fQ" placeholder="Add a food: roti, dal, paneer"></label><div id="fR" class="res hidden" style="max-height:240px"></div>' +
      '<div class="row sm"><span class="mut">Not in the list?</span><button class="btn ghost sm" id="fCustom">Add my own estimate</button></div>' +
      '<div class="kpi" style="padding:12px"><span class="ic tone-gold">' + I('flame') + '</span><div class="sp"><div class="v" id="fTot">0 kcal</div><div class="k" id="fTotP">0 g protein</div></div>' + cite('IFCT_2017') + '</div>' +
      '<div class="xs dim">Photos are analysed once and not stored.</div>' + foot('fGo', 'Save meal'), {}, function () {
      function totals() {
        var tk = 0, tp = 0; items.forEach(function (it) { if (it.food) { tk += it.food.kcal * (it.grams || 0) / 100; tp += (it.food.protein_g || 0) * (it.grams || 0) / 100; } else tk += +it.kcal || 0; });
        $('fTot').textContent = U.n0(tk) + ' kcal'; $('fTotP').textContent = U.n0(tp) + ' g protein';
        items.forEach(function (it, i) { var el = document.querySelector('[data-kc="' + i + '"]'); if (el) el.textContent = U.n0(it.food ? it.food.kcal * (it.grams || 0) / 100 : (it.kcal || 0)); });
      }
      function draw() {
        $('fItems').innerHTML = items.map(function (it, i) {
          return '<div class="fitem"><div class="sp"><b>' + esc(it.name) + '</b>' + (it.ai ? ' <span class="pill blue">Photo</span>' : '') +
            (it.alts && it.alts.length > 1 ? '<select data-alt="' + i + '" class="xs">' + it.alts.map(function (f) { return '<option value="' + esc(f.id) + '"' + (it.food && it.food.id === f.id ? ' selected' : '') + '>' + esc(f.name.slice(0, 48)) + (f.source_id === 'IFCT_2017' ? ' · IFCT' : '') + '</option>'; }).join('') + '</select>' : '<div class="xs dim">' + esc(it.food ? it.food.name.slice(0, 60) : 'Your estimate') + '</div>') + '</div>' +
            (it.food ? '<label class="gr"><input type="number" min="1" max="3000" value="' + (it.grams || '') + '" data-g="' + i + '" inputmode="numeric"><span>g</span></label>' : '<label class="gr"><input type="number" min="0" max="3000" value="' + (it.kcal || '') + '" data-k="' + i + '" inputmode="numeric"><span>kcal</span></label>') +
            '<b class="sm" data-kc="' + i + '" style="min-width:44px;text-align:right"></b><button class="btn ghost sm ic" data-rm="' + i + '" aria-label="Remove">' + I('x', 's') + '</button></div>';
        }).join('');
        totals();
        on('[data-g]', 'input', function (el) { items[+el.dataset.g].grams = +el.value; totals(); }, $('fItems'));
        on('[data-k]', 'input', function (el) { items[+el.dataset.k].kcal = +el.value; totals(); }, $('fItems'));
        on('[data-rm]', 'click', function (el) { items.splice(+el.dataset.rm, 1); draw(); }, $('fItems'));
        on('[data-alt]', 'change', function (el) { var it = items[+el.dataset.alt]; it.food = it.alts.find(function (f) { return f.id === el.value; }); totals(); }, $('fItems'));
      }
      $('fCam').onclick = function () { $('fPic').setAttribute('capture', 'environment'); $('fPic').click(); };
      $('fGal').onclick = function () { $('fPic').removeAttribute('capture'); $('fPic').click(); };
      $('fPic').onchange = async function () {
        var f = this.files && this.files[0]; if (!f) return;
        try {
          var data = await shrink(f); $('fPrev').src = data; $('fPrev').classList.remove('hidden'); $('fAi').innerHTML = I('clock', 's') + ' Reading your plate…';
          var r = await sb.functions.invoke('meal-vision', { body: { image: data } }), d = r.data || {};
          if (r.error || d.error) { var m = d.error; if (!m && r.error && r.error.context && r.error.context.json) { try { m = (await r.error.context.json()).error; } catch (e) { /* */ } } $('fAi').textContent = m || 'Recognition failed. Add the items yourself.'; return; }
          source = 'photo'; $('fAi').textContent = d.note || (d.items.length ? 'Check each item and adjust the weight.' : 'No food found. Add the items yourself.');
          for (var i = 0; i < d.items.length; i++) {
            var x = d.items[i], alts = await searchFoods(x.search); if (!alts.length) alts = await searchFoods(x.name.split(' ').slice(-1)[0]);
            items.push({ name: x.name, grams: x.grams, ai: true, alts: alts.slice(0, 8), food: alts[0] || null, kcal: null });
          }
          draw();
        } catch (e) { $('fAi').textContent = e.message; }
      };
      var tm; $('fQ').oninput = function () {
        clearTimeout(tm); var v = this.value; tm = setTimeout(async function () {
          var res = await searchFoods(v), box = $('fR'); box.classList.toggle('hidden', v.trim().length < 2);
          box.innerHTML = res.map(function (f, i) { return '<button data-f="' + i + '"><span class="sp"><b>' + esc(f.name) + '</b><div class="xs dim">' + esc((f.local_names || '').slice(0, 60)) + '</div></span><span class="xs" style="text-align:right">' + U.n0(f.kcal) + ' kcal<div class="dim">per 100 g</div></span></button>'; }).join('') || '<div class="empty sm">No match</div>';
          on('[data-f]', 'click', function (b) { var f = res[+b.dataset.f]; items.push({ name: f.name.split(',')[0], grams: 100, food: f, alts: [f] }); $('fQ').value = ''; box.classList.add('hidden'); draw(); }, box);
        }, 250);
      };
      $('fCustom').onclick = function () { var n = ($('fQ').value || '').trim() || 'Other item'; items.push({ name: n, kcal: null, food: null }); $('fQ').value = ''; $('fR').classList.add('hidden'); draw(); };
      $('fGo').onclick = async function () {
        if (!items.length) return U.toast('Add at least one item', true);
        var row = { client_id: cid(), eaten_at: new Date().toISOString(), slot: val('fS'), adherence: hasPlan ? 'extra' : 'unplanned', source: source,
          description: items.map(function (i) { return i.name; }).join(', ').slice(0, 300),
          items: items.map(function (i) { return i.food ? { food_id: i.food.id, name: i.name, grams: i.grams, ai: !!i.ai } : { name: i.name, kcal: i.kcal || 0, ai: !!i.ai }; }) };
        if (await q(sb.from('meal_logs').insert(row))) { U.close(); U.toast('Meal logged'); done(); }
      };
      if (camera) setTimeout(function () { $('fCam').click(); }, 150);
    });
  }
  A.mealDrawer = mealDrawer;

  /* ---------- workout logging (against the plan or free) ---------- */
  var CATS = [['walk', 'Walk'], ['run', 'Run'], ['cycle', 'Cycle'], ['yoga', 'Yoga'], ['strength', 'Strength'], ['dance', 'Dance'], ['sport', 'Sport'], ['home', 'Home'], ['custom', 'Other'], ['steps', 'Steps']];
  async function workoutDrawer(sess, done) {
    var kg = await currentKg(), t = today();
    var pre = sess && sess.activity_code ? S.activities.find(function (a) { return a.code === sess.activity_code; }) : null, c = pre ? pre.category : sess ? 'custom' : 'walk';
    U.open(U.dhead(sess ? sess.title : 'Log workout') + (sess && sess.details ? '<div class="sm mut" style="white-space:pre-wrap">' + esc(sess.details) + '</div>' : '') +
      (sess ? '' : '<div class="chips" id="mvC">' + CATS.map(function (x) { return '<button type="button" data-c="' + x[0] + '" class="' + (x[0] === c ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>') +
      '<label class="f" id="mvAw">Activity<select id="mvA"></select></label><label class="f hidden" id="mvCw">What did you do?<input id="mvX" value="' + esc(sess && !pre ? sess.title : '') + '"></label>' +
      '<div class="grid g2"><label class="f" id="mvMw">Minutes<input id="mvM" type="number" min="1" max="600" inputmode="numeric" value="' + (sess && sess.minutes ? sess.minutes : '') + '"></label><label class="f">Steps<input id="mvS" type="number" min="0" max="100000" inputmode="numeric"></label></div>' +
      '<div class="kpi" style="padding:12px"><span class="ic tone-gold">' + I('flame') + '</span><div class="sp"><div class="v" id="mvE">—</div><div class="k" id="mvEk">Estimated kcal</div></div>' + cite('COMPENDIUM_2024') + '</div>' +
      '<label class="f">Your own figure (kcal)<input id="mvK" type="number" min="0" max="5000" inputmode="numeric" placeholder="From your watch, if any"></label>' +
      '<label class="f">Date<input id="mvD" type="date" value="' + t + '" max="' + t + '" min="' + U.addDays(t, -14) + '"></label>' + foot('mvGo'), {}, function () {
      function fill() {
        $('mvAw').classList.toggle('hidden', c === 'custom' || c === 'steps'); $('mvCw').classList.toggle('hidden', c !== 'custom'); $('mvMw').classList.toggle('hidden', c === 'steps');
        $('mvA').innerHTML = S.activities.filter(function (a) { return a.category === c; }).map(function (a) { return '<option value="' + esc(a.code) + '"' + (pre && pre.code === a.code ? ' selected' : '') + '>' + esc(a.display_name) + '</option>'; }).join(''); est();
      }
      function est() { var a = S.activities.find(function (x) { return x.code === val('mvA'); }), k = a && c !== 'custom' && c !== 'steps' ? E.movementKcal(a.met, kg, num('mvM')) : null; $('mvE').textContent = k ? k.gross : '—'; $('mvEk').textContent = k ? 'Estimated kcal · ' + a.met + ' MET' : 'Estimated kcal'; }
      on('[data-c]', 'click', function (b) { c = b.dataset.c; [].forEach.call($('mvC').children, function (x) { x.classList.toggle('on', x === b); }); fill(); }, $('layer'));
      $('mvA').onchange = est; $('mvM').oninput = est; fill();
      $('mvGo').onclick = async function () {
        var row = { client_id: cid(), performed_on: val('mvD'), plan_session_id: sess ? sess.id : null, activity_code: c === 'custom' || c === 'steps' ? null : val('mvA'), custom_activity: c === 'custom' ? val('mvX') : null, minutes: c === 'steps' ? null : num('mvM'), steps: num('mvS'), kcal_user: num('mvK') };
        if (c !== 'steps' && !row.minutes) return U.toast('Enter minutes', true);
        if (c === 'steps' && !row.steps) return U.toast('Enter steps', true);
        if (c === 'custom' && !row.custom_activity) return U.toast('Describe the activity', true);
        if (await q(sb.from('movement_logs').insert(row))) { U.close(); U.toast('Workout saved'); done(); }
      };
    });
  }
  A.workoutDrawer = workoutDrawer;

  /* ---------- recipe sheet ---------- */
  A.recipeSheet = async function (id, sv) {
    var r = await Promise.all([q(sb.from('recipes').select('*').eq('id', id).single()), q(sb.from('recipe_ingredients').select('grams, foods(name)').eq('recipe_id', id).order('position'))]);
    var rec = r[0], ing = r[1] || []; if (!rec) return; sv = sv || 1; var ps = rec.per_serving || {};
    U.open(U.dhead(rec.name) + (rec.prep_method ? '<div class="sm dim">' + esc(rec.prep_method) + '</div>' : '') +
      '<div class="mstats"><div><b>' + U.n0(ps.kcal * sv) + '</b><span>kcal</span></div><div><b>' + U.n1(ps.protein_g * sv) + '</b><span>protein g</span></div><div><b>' + U.n1(ps.carb_g * sv) + '</b><span>carbs g</span></div><div><b>' + U.n1(ps.fat_g * sv) + '</b><span>fat g</span></div></div>' +
      '<h3>Ingredients <span class="xs dim">for ' + rec.servings + ' serving' + (rec.servings > 1 ? 's' : '') + '</span></h3><div class="feed">' + ing.map(function (i) { return '<div class="it" style="padding:8px 0"><span class="sp">' + esc(i.foods.name) + '</span><b class="sm">' + U.n0(i.grams) + ' g</b></div>'; }).join('') + '</div>' +
      ((rec.steps || []).length ? '<h3>Method</h3><ol style="padding-left:18px;display:flex;flex-direction:column;gap:8px">' + rec.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' : '') +
      '<div class="xs dim">Per serving: ' + (ps.grams ? ps.grams + ' g · ' : '') + 'fibre ' + U.n1(ps.fibre_g) + ' g · iron ' + (ps.iron_mg == null ? '—' : ps.iron_mg) + ' mg · calcium ' + U.n0(ps.calcium_mg) + ' mg ' + cite('IFCT_2017') + '</div>');
  };

  /* ---------- weigh-in ---------- */
  var SITES = [['chest_cm', 'Chest'], ['waist_cm', 'Waist'], ['hips_cm', 'Hips'], ['thighs_cm', 'Thighs'], ['arms_cm', 'Arms']];
  A.SITES = SITES;
  A.weighDrawer = function (done) {
    var t = today();
    U.open(U.dhead('Weigh-in') + '<div class="grid g2"><label class="f">Date<input id="wD" type="date" value="' + t + '" max="' + t + '" min="' + U.addDays(t, -14) + '"></label><label class="f">Weight (kg)<input id="wW" type="number" step="0.1" min="30" max="250" inputmode="decimal"></label></div>' +
      '<div class="sm" style="font-weight:700">Measurements (inches)</div><div class="grid g3" style="grid-template-columns:repeat(3,1fr)">' + SITES.map(function (s) { return '<label class="f">' + s[1] + '<input id="w' + s[1] + '" type="number" step="0.1" min="5" max="80" inputmode="decimal"></label>'; }).join('') + '</div>' +
      '<div class="xs dim">Same time of day, before breakfast.</div>' + foot('wGo'), {}, function () {
      $('wGo').onclick = async function () {
        var cm = function (id) { var v = num(id); return v == null ? null : Math.round(v * 25.4) / 10; };
        var row = { client_id: cid(), measured_on: val('wD'), weight_kg: num('wW'), chest_cm: cm('wChest'), waist_cm: cm('wWaist'), hips_cm: cm('wHips'), thighs_cm: cm('wThighs'), arms_cm: cm('wArms') };
        if (row.weight_kg == null && !SITES.some(function (s) { return row[s[0]] != null; })) return U.toast('Enter at least one value', true);
        if (await q(sb.from('measurements').insert(row))) { U.close(); U.toast('Saved'); done(); }
      };
    });
  };

  /* ---------- messages ---------- */
  A.views.messages = async function () {
    var list = await q(sb.from('messages').select('*').eq('client_id', cid()).order('created_at').limit(200)) || [];
    var me = S.me;
    $('main').innerHTML = '<div class="card"><div class="row nw">' + U.av(me.coach_name || 'Coach') + '<div><b>' + esc(me.coach_name || 'Your coach') + '</b><div class="xs dim">' + esc(me.coach_credentials || '') + '</div></div></div></div>' +
      '<div class="thread" id="thr">' + (list.length ? list.map(function (m) { return '<div class="bub ' + (m.from_staff ? 'them' : 'me') + '"><div>' + esc(m.body) + '</div><span>' + U.dtime(m.created_at) + '</span></div>'; }).join('') : '<div class="empty sm">Say hello to your coach</div>') + '</div>' +
      '<div class="compose"><textarea id="mT" rows="1" maxlength="2000" placeholder="Message"></textarea><button class="btn pri ic" id="mGo" aria-label="Send">' + I('send', 's') + '</button></div>';
    window.scrollTo(0, document.body.scrollHeight);
    var ids = list.filter(function (m) { return m.from_staff && !m.read_at; }).map(function (m) { return m.id; });
    if (ids.length) { await sb.from('messages').update({ read_at: new Date().toISOString() }).in('id', ids); unread(); }
    $('mGo').onclick = async function () { var b = val('mT'); if (!b) return; if (await q(sb.from('messages').insert({ client_id: cid(), body: b }))) A.views.messages(); };
  };

  sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') S.me = null; });
  document.addEventListener('DOMContentLoaded', start);
})();
