/* Client app — Plan, Progress (overview, calendar, trackers, badges), Me */
(function () {
  'use strict';
  var A = window.CA, U = window.UI, sb = A.sb, S = A.S, q = A.q, on = A.on, card = A.card, cite = A.cite, $ = U.$, esc = U.esc, I = U.icon, val = U.val;

  /* ---------- Plan ---------- */
  var PW = null, PD = null;
  A.views.plan = async function () {
    var t = A.today(); if (!PW) PW = U.monday(t);
    var wp = await A.weekPlan(PW);
    if (PD == null) PD = PW === U.monday(t) ? A.dayIdx(t) : 0;
    var h = '<div class="row"><button class="btn ghost sm ic" id="pwP" aria-label="Previous week">' + I('chevl', 's') + '</button><b>Week of ' + U.dt(PW) + '</b><button class="btn ghost sm ic" id="pwN" aria-label="Next week">' + I('chevr', 's') + '</button></div>';
    if (!wp) { $('main').innerHTML = h + '<div class="card empty">' + I('cal', 'l') + 'No plan for this week yet</div>'; bindW(); return; }
    h += '<div class="dchips">' + A.DAYS.map(function (d, i) { var dd = U.addDays(PW, i); return '<button data-d="' + i + '" class="' + (i === PD ? 'on' : '') + (dd === t ? ' today' : '') + '"><span>' + d + '</span>' + dd.slice(8) + '</button>'; }).join('') + '</div>';
    var dm = wp.meals.filter(function (m) { return m.day_index === PD && m.slot !== 'travel'; }), tr = wp.meals.filter(function (m) { return m.day_index === PD && m.slot === 'travel'; });
    var ss = wp.sessions.filter(function (x) { return x.day_index === PD; }), tot = dm.reduce(function (s, m) { return s + A.kc(m.recipes, m.servings); }, 0);
    function mrow(m) {
      return '<div class="mc"><div class="sp">' + (m.slot !== 'travel' ? '<div class="slot">' + esc(A.SLOT[m.slot]) + '</div>' : '') + '<div class="nm" data-rec="' + m.recipe_id + '" data-sv="' + m.servings + '">' + esc(m.recipes.name) + '</div><div class="xs dim">' + (+m.servings !== 1 ? m.servings + ' servings · ' : '') + U.n0(A.kc(m.recipes, m.servings)) + ' kcal' + (m.note ? ' · ' + esc(m.note) : '') + '</div>' +
        (m.alternative_recipe_ids.length ? '<div class="xs" style="margin-top:4px;color:var(--blue)">Or: ' + m.alternative_recipe_ids.map(function (a) { return wp.alt[a] ? '<a data-rec="' + a + '" data-sv="' + m.servings + '" style="cursor:pointer;text-decoration:underline">' + esc(wp.alt[a].name) + '</a> <span class="dim">' + U.n0(A.kc(wp.alt[a], m.servings)) + '</span>' : ''; }).join(', ') + '</div>' : '') + '</div>' + I('chevr', 's') + '</div>';
    }
    h += card('Meals · ' + A.DAYS[PD] + ' ' + U.dshort(U.addDays(PW, PD)), dm.length ? dm.map(mrow).join('') : '<div class="empty sm">No meals planned</div>', '<span class="pill">' + U.n0(tot) + ' kcal</span>');
    h += card('Workout', ss.length ? ss.map(function (x) { var it = A.INT[x.intensity]; return '<div class="mc"><span class="st tone-blue">' + I('activity', 's') + '</span><div class="sp"><div class="nm">' + esc(x.title) + '</div><div class="xs dim">' + (x.minutes ? x.minutes + ' min' : '') + (it ? ' · ' + it[0] : '') + '</div>' + (x.details ? '<div class="sm mut" style="white-space:pre-wrap;margin-top:4px">' + esc(x.details) + '</div>' : '') + '</div></div>'; }).join('') : '<div class="empty sm">Rest day</div>');
    if (tr.length) h += card('Travel meals', tr.map(mrow).join(''));
    if (wp.p.coach_note) h += card('From your coach', '<div style="white-space:pre-wrap">' + esc(wp.p.coach_note) + '</div>');
    if (wp.p.movement_note) h += card('Movement this week', '<div style="white-space:pre-wrap">' + esc(wp.p.movement_note) + '</div>');
    $('main').innerHTML = h; bindW();
    on('[data-d]', 'click', function (b) { PD = +b.dataset.d; A.views.plan(); });
    on('[data-rec]', 'click', function (el) { A.recipeSheet(el.dataset.rec, +el.dataset.sv); });
  };
  function bindW() { $('pwP').onclick = function () { PW = U.addDays(PW, -7); PD = 0; A.views.plan(); }; $('pwN').onclick = function () { PW = U.addDays(PW, 7); PD = 0; A.views.plan(); }; }

  /* ---------- Progress ---------- */
  var PT = [['overview', 'Overview'], ['calendar', 'Calendar'], ['trackers', 'Trackers'], ['badges', 'Badges']];
  A.views.progress = async function (sub) {
    sub = sub || 'overview';
    var since = S.me.start_date && S.me.start_date < A.today() ? Math.min(366, Math.round((new Date(A.today()) - new Date(S.me.start_date)) / 864e5) + 1) : 30;
    var r = await Promise.all([q(sb.rpc('client_daily', { cid: A.cid(), days: Math.max(since, 30) })), q(sb.from('measurements').select('*').eq('client_id', A.cid()).order('measured_on')), q(sb.from('pauses').select('starts_on, ends_on, reason').eq('client_id', A.cid()))]);
    var D = { daily: r[0] || [], ms: r[1] || [], pauses: r[2] || [] };
    D.ws = D.ms.filter(function (m) { return m.weight_kg != null; });
    $('main').innerHTML = '<div class="seg wide">' + PT.map(function (x) { return '<a href="#/progress/' + x[0] + '" class="' + (x[0] === sub ? 'on' : '') + '">' + x[1] + '</a>'; }).join('') + '</div><div id="pv" class="cmain" style="padding:0"></div>';
    ({ overview: overview, calendar: calendar, trackers: trackers, badges: badgesView }[sub] || overview)(D);
  };

  function dims(days) {
    var n = days.length || 1, tg = S.target || {}, wt = tg.water_l || 2.5;
    var planned = days.reduce(function (s, d) { return s + d.on_plan + d.off_plan + d.skipped; }, 0), onp = days.reduce(function (s, d) { return s + d.on_plan; }, 0);
    var mins = days.reduce(function (s, d) { return s + (d.move_min || 0); }, 0);
    return [
      ['Meals', planned ? onp / planned * 100 : 0], ['Activity', Math.min(100, mins / ((tg.active_minutes_per_week || 150) * n / 7) * 100)],
      ['Sleep', days.filter(function (d) { return d.sleep != null && +d.sleep >= 7 && +d.sleep <= 9; }).length / n * 100],
      ['Water', days.filter(function (d) { return d.water != null && +d.water >= wt * 0.9; }).length / n * 100],
      ['Check-ins', days.filter(function (d) { return d.energy != null || d.water != null; }).length / n * 100],
      ['Logging', days.filter(function (d) { return d.meals > 0; }).length / n * 100]
    ];
  }
  function radar(a, b) {
    var W = 300, c = 150, R = 105, n = a.length, s = '<svg viewBox="0 0 300 290" class="radar" role="img">';
    function pt(i, v) { var ang = -Math.PI / 2 + i * 2 * Math.PI / n; return [c + Math.cos(ang) * R * v / 100, 145 + Math.sin(ang) * R * v / 100]; }
    [25, 50, 75, 100].forEach(function (g) { s += '<polygon points="' + a.map(function (_, i) { return pt(i, g).join(','); }).join(' ') + '" fill="none" stroke="#E4E7EB"/>'; });
    a.forEach(function (d, i) { var p = pt(i, 100), l = pt(i, 122); s += '<line x1="' + c + '" y1="145" x2="' + p[0] + '" y2="' + p[1] + '" stroke="#E4E7EB"/><text x="' + l[0] + '" y="' + (l[1] + 4) + '" text-anchor="middle" style="font-size:11.5px;font-weight:650;fill:#4A5563">' + esc(d[0]) + '</text>'; });
    if (b) s += '<polygon points="' + b.map(function (d, i) { return pt(i, Math.max(4, d[1])).join(','); }).join(' ') + '" fill="rgba(138,148,163,.12)" stroke="#8A94A3" stroke-dasharray="4 3" stroke-width="1.5"/>';
    s += '<polygon points="' + a.map(function (d, i) { return pt(i, Math.max(4, d[1])).join(','); }).join(' ') + '" fill="rgba(14,107,92,.2)" stroke="#0E6B5C" stroke-width="2.2"/>';
    a.forEach(function (d, i) { var p = pt(i, Math.max(4, d[1])); s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="#0E6B5C"><title>' + esc(d[0]) + ': ' + Math.round(d[1]) + '</title></circle>'; });
    return s + '</svg>';
  }
  function overview(D) {
    var d = D.daily, cur = d.slice(-7), prev = d.slice(-14, -7), a = dims(cur), b = prev.length === 7 ? dims(prev) : null;
    var ws = D.ws, w0 = ws.length ? +ws[0].weight_kg : null, w1 = ws.length ? +ws[ws.length - 1].weight_kg : null, goal = S.me.goal_weight_kg ? +S.me.goal_weight_kg : null;
    var score = Math.round(a.reduce(function (s, x) { return s + x[1]; }, 0) / a.length), pscore = b ? Math.round(b.reduce(function (s, x) { return s + x[1]; }, 0) / b.length) : null;
    $('pv').innerHTML = '<div class="grid g3" style="grid-template-columns:repeat(3,1fr)">' + mini(w1 == null ? '—' : U.n1(w1), 'kg now') + mini(w0 != null && w1 != null ? (w1 - w0 > 0 ? '+' : '') + U.n1(w1 - w0) : '—', 'kg change') + mini(goal ? U.n1(goal) : '—', 'goal kg') + '</div>' +
      card('This week', '<div class="radwrap">' + radar(a, b) + '</div><div class="row" style="justify-content:center;gap:18px"><div style="text-align:center"><div style="font-size:28px;font-weight:800;color:var(--pri)">' + score + '</div><div class="xs dim">Week score</div></div>' +
        (pscore != null ? '<div style="text-align:center"><div style="font-size:28px;font-weight:800;color:var(--ink3)">' + pscore + '</div><div class="xs dim">Last week</div></div>' : '') + '</div>' +
        '<div class="legend" style="justify-content:center;margin-top:8px"><span><i style="background:var(--pri)"></i>This week</span>' + (b ? '<span><i style="background:var(--ink3)"></i>Last week</span>' : '') + '</div>') +
      card('Weight', '<div id="chW"></div><div class="legend" style="margin-top:6px"><span><i style="background:var(--pri)"></i>Your weight</span>' + (goal ? '<span><i style="background:var(--gold)"></i>Goal</span>' : '') + '</div>', '<button class="btn sm pri" id="wAdd">' + I('plus', 's') + 'Weigh-in</button>') +
      sitesCard(D.ms);
    U.line($('chW'), ws.map(function (m) { return { x: m.measured_on, y: m.weight_kg }; }), { goal: goal, unit: ' kg', h: 200, xEnd: S.me.event_date });
    $('wAdd').onclick = function () { A.weighDrawer(function () { A.views.progress('overview'); }); };
  }
  function mini(v, k) { return '<div class="card" style="padding:12px;text-align:center"><div style="font-size:20px;font-weight:800">' + esc(v) + '</div><div class="xs dim">' + k + '</div></div>'; }
  function sitesCard(ms) {
    var inch = function (v) { return v == null ? null : v / 2.54; };
    var rows = A.SITES.map(function (s) { var v = ms.filter(function (m) { return m[s[0]] != null; }); if (!v.length) return ''; var a = inch(v[0][s[0]]), b = inch(v[v.length - 1][s[0]]); return '<div><b>' + U.n1(b) + '</b><span>' + s[1] + (v.length > 1 ? ' · ' + (b - a > 0 ? '+' : '') + U.n1(b - a) : '') + '</span></div>'; }).filter(Boolean);
    return rows.length ? card('Measurements', '<div class="mstats" style="grid-template-columns:repeat(' + Math.min(5, rows.length) + ',1fr)">' + rows.join('') + '</div><div class="xs dim" style="margin-top:8px">Inches</div>') : '';
  }

  /* calendar */
  var CM = null;
  function calendar(D) {
    var me = S.me, t = A.today(), start = me.start_date || (D.daily[0] || {}).day || t, end = me.event_date || U.addDays(t, 60);
    var byDay = {}; D.daily.forEach(function (d) { byDay[d.day] = d; });
    var wDay = {}; D.ws.forEach(function (m) { wDay[m.measured_on] = m.weight_kg; });
    function paused(d) { return D.pauses.some(function (p) { return p.starts_on <= d && p.ends_on >= d; }); }
    if (!CM) CM = t.slice(0, 7);
    var first = CM + '-01', mStart = start.slice(0, 7), mEnd = end.slice(0, 7);
    var dt = new Date(first + 'T00:00:00Z'), y = dt.getUTCFullYear(), mo = dt.getUTCMonth(), dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), lead = (dt.getUTCDay() + 6) % 7;
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<div></div>';
    for (var dd = 1; dd <= dim; dd++) {
      var day = CM + '-' + String(dd).padStart(2, '0'), x = byDay[day], cls = 'cd', mark = '';
      if (day < start || day > end) cls += ' out';
      else if (day > t) cls += ' fut';
      else if (paused(day)) cls += ' pz';
      else if (x && x.meals > 0) { var pl = x.on_plan + x.off_plan + x.skipped, r2 = pl ? x.on_plan / pl : 1; cls += r2 >= 0.8 ? ' g' : r2 >= 0.5 ? ' m' : ' b'; }
      else if (day <= t) cls += ' miss';
      if (day === t) cls += ' now';
      if (day === me.event_date) mark = '<i class="ev">' + I('star', 's') + '</i>';
      else if (day === me.outfit_fitting_date) mark = '<i class="ev">' + I('flag', 's') + '</i>';
      cells += '<button class="' + cls + '" data-day="' + day + '"><span>' + dd + '</span>' + mark + '<em>' + (x && x.move_min ? '<u class="dm"></u>' : '') + (wDay[day] ? '<u class="dw"></u>' : '') + '</em></button>';
    }
    // expected vs actual
    var ws = D.ws, w0 = ws.length ? +ws[0].weight_kg : null, w1 = ws.length ? +ws[ws.length - 1].weight_kg : null, goal = me.goal_weight_kg ? +me.goal_weight_kg : null;
    var span = me.event_date && me.start_date ? (new Date(me.event_date) - new Date(me.start_date)) / 864e5 : null, gone = me.start_date ? Math.max(0, (new Date(t) - new Date(me.start_date)) / 864e5) : null;
    var expNow = w0 != null && goal != null && span ? w0 - (w0 - goal) * Math.min(1, gone / span) : null, pace = w0 != null && goal != null && span ? (w0 - goal) / (span / 7) : null;
    var tl = span ? '<div class="tline"><div class="jbar"><b style="width:' + Math.min(100, gone / span * 100) + '%"></b><i style="left:' + Math.min(100, gone / span * 100) + '%"></i></div><div class="jlab"><span>' + U.dshort(me.start_date) + '</span><span>Today</span><span>' + U.dshort(me.event_date) + '</span></div></div>' : '';
    $('pv').innerHTML = card('Timeline', tl + '<div class="mstats" style="grid-template-columns:repeat(3,1fr);margin-top:12px"><div><b>' + (span ? Math.round(gone / 7) + ' / ' + Math.round(span / 7) : '—') + '</b><span>weeks</span></div><div><b>' + (expNow != null ? U.n1(expNow) : '—') + '</b><span>on-pace kg</span></div><div><b>' + U.n1(w1) + '</b><span>actual kg</span></div></div>' +
        (pace != null && pace > 1 ? '<div class="alert gold" style="margin-top:10px">' + I('info', 's') + 'Your goal needs more than 1 kg a week. Your coach will set a safe pace. ' + cite('NHLBI_1998') + '</div>' : '')) +
      card('<span class="row nw"><button class="btn ghost sm ic" id="cmP"' + (CM <= mStart ? ' disabled' : '') + ' aria-label="Previous month">' + I('chevl', 's') + '</button>' + new Date(first + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + '<button class="btn ghost sm ic" id="cmN"' + (CM >= mEnd ? ' disabled' : '') + ' aria-label="Next month">' + I('chevr', 's') + '</button></span>',
        '<div class="cal">' + A.DAYS.map(function (d) { return '<div class="cdh">' + d[0] + '</div>'; }).join('') + cells + '</div>' +
        '<div class="legend" style="margin-top:10px;flex-wrap:wrap"><span><i class="lg g"></i>On plan</span><span><i class="lg m"></i>Partly</span><span><i class="lg b"></i>Off plan</span><span><i class="lg miss"></i>Not logged</span><span><i class="lg pz"></i>Break</span><span><u class="dm"></u>Workout</span><span><u class="dw"></u>Weigh-in</span><span>' + I('star', 's') + 'Event</span></div>');
    $('cmP').onclick = function () { var d2 = new Date(first + 'T00:00:00Z'); d2.setUTCMonth(d2.getUTCMonth() - 1); CM = d2.toISOString().slice(0, 7); calendar(D); };
    $('cmN').onclick = function () { var d2 = new Date(first + 'T00:00:00Z'); d2.setUTCMonth(d2.getUTCMonth() + 1); CM = d2.toISOString().slice(0, 7); calendar(D); };
    on('[data-day]', 'click', function (b) {
      var day = b.dataset.day, x = byDay[day]; if (!x && !wDay[day]) return;
      x = x || {};
      U.open(U.dhead(U.dt(day)) + '<div class="mstats"><div><b>' + U.n0(x.kcal) + '</b><span>kcal</span></div><div><b>' + (x.on_plan || 0) + '/' + ((x.on_plan || 0) + (x.off_plan || 0) + (x.skipped || 0)) + '</b><span>on plan</span></div><div><b>' + (x.move_min || 0) + '</b><span>active min</span></div><div><b>' + (wDay[day] ? U.n1(wDay[day]) : '—') + '</b><span>kg</span></div></div>' +
        '<dl class="kv"><dt>Water</dt><dd>' + (x.water != null ? A.L(x.water) + ' L' : '—') + '</dd><dt>Sleep</dt><dd>' + (x.sleep != null ? U.n1(x.sleep) + ' h' : '—') + '</dd><dt>Energy</dt><dd>' + (x.energy ? A.SCALE.energy[1][x.energy - 1] : '—') + '</dd><dt>Mood</dt><dd>' + (x.mood ? A.SCALE.mood[1][x.mood - 1] : '—') + '</dd><dt>Hunger</dt><dd>' + (x.hunger ? A.SCALE.hunger[1][x.hunger - 1] : '—') + '</dd></dl>', { center: true });
    });
  }

  /* trackers with bands and meanings */
  function trackers(D) {
    var d = D.daily.slice(-30), tg = S.target || {}, wt = tg.water_l || 2.5, perDay = (tg.active_minutes_per_week || 150) / 7;
    var T = [
      { k: 'move_min', n: 'Activity', u: 'min', ic: 'activity', src: 'WHO_PA_2020', bands: [[0, perDay * 0.5, 'Inactive', 'b'], [perDay * 0.5, perDay, 'Some movement', 'm'], [perDay, 1e9, 'On target', 'g']], note: Math.round(perDay) + ' min a day meets ' + (tg.active_minutes_per_week || 150) + ' a week' },
      { k: 'sleep', n: 'Sleep', u: 'h', ic: 'moon', src: 'SLEEP_AASM_2015', bands: [[0, 6, 'Short', 'b'], [6, 7, 'Borderline', 'm'], [7, 9.01, 'Recommended', 'g'], [9.01, 99, 'Long', 'm']], note: '7–9 hours for adults' },
      { k: 'water', n: 'Hydration', u: 'L', ic: 'drop', src: 'DGI_2024', bands: [[0, wt * 0.6, 'Low', 'b'], [wt * 0.6, wt * 0.9, 'Close', 'm'], [wt * 0.9, 99, 'On target', 'g']], note: 'Target ' + A.L(wt) + ' L a day' },
      { k: 'energy', n: 'Energy', u: '/5', ic: 'flame', bands: [[0, 2.5, 'Low', 'b'], [2.5, 3.5, 'Steady', 'm'], [3.5, 9, 'Good', 'g']], alert: function (v) { return v < 2.5; }, alertTxt: 'Low energy for several days. Tell your coach.' },
      { k: 'mood', n: 'Mood', u: '/5', ic: 'heart', bands: [[0, 2.5, 'Low', 'b'], [2.5, 3.5, 'Okay', 'm'], [3.5, 9, 'Good', 'g']], alert: function (v) { return v < 2.5; }, alertTxt: 'Mood has been low. Talk to your coach or someone you trust.' },
      { k: 'hunger', n: 'Hunger', u: '/5', ic: 'utensils', bands: [[0, 2.5, 'Satisfied', 'g'], [2.5, 3.5, 'Comfortable', 'g'], [3.5, 9, 'Hungry', 'b']], alert: function (v) { return v >= 3.5; }, alertTxt: 'Often hungry. Your coach may need to adjust your plan.' }
    ];
    var COL = { g: '#0E6B5C', m: '#E29A2E', b: '#C23B2E' };
    function band(t, v) { return t.bands.find(function (b) { return v >= b[0] && v < b[1]; }) || t.bands[t.bands.length - 1]; }
    $('pv').innerHTML = T.map(function (t, i) {
      var vals = d.slice(-7).map(function (x) { return x[t.k]; }).filter(function (v) { return v != null; }).map(Number), avg = vals.length ? vals.reduce(function (s, v) { return s + v; }, 0) / vals.length : null, b = avg == null ? null : band(t, avg);
      var warn = t.alert && avg != null && vals.length >= 3 && t.alert(avg);
      return '<div class="card trk"><div class="card-h"><span class="ic tone-' + (b ? { g: 'pri', m: 'gold', b: 'red' }[b[3]] : 'blue') + ' sq">' + I(t.ic, 's') + '</span><h2>' + t.n + '</h2>' + (t.src ? cite(t.src) : '') + '<span class="sp"></span><div style="text-align:right"><b style="font-size:20px">' + (avg == null ? '—' : t.u === 'min' ? Math.round(avg) : U.n1(avg)) + '</b> <span class="xs dim">' + t.u + '</span><div class="xs" style="color:' + (b ? COL[b[3]] : 'var(--ink3)') + ';font-weight:700">' + (b ? b[2] : 'No data') + ' · 7-day avg</div></div></div>' +
        '<div id="trk' + i + '"></div><div class="bands">' + t.bands.filter(function (x, j, arr) { return arr.findIndex(function (y) { return y[2] === x[2]; }) === j; }).map(function (x) { return '<span><i style="background:' + COL[x[3]] + '"></i>' + x[2] + '</span>'; }).join('') + '</div>' +
        (t.note ? '<div class="xs dim" style="margin-top:4px">' + esc(t.note) + '</div>' : '') + (warn ? '<a class="alert gold" style="margin-top:10px" href="#/messages">' + I('chat', 's') + esc(t.alertTxt) + '</a>' : '') + '</div>';
    }).join('');
    T.forEach(function (t, i) { U.bars($('trk' + i), d.map(function (x) { var v = x[t.k] == null ? 0 : +x[t.k]; return { l: U.dshort(x.day).split(' ')[0], v: v, c: v ? COL[band(t, v)[3]] : null }; }), { h: 130, unit: ' ' + t.u, min: t.u === '/5' ? 5 : 1 }); });
  }

  /* badges */
  function runMax(days, ok) { var best = 0, cur = 0; days.forEach(function (d) { if (ok(d)) { cur++; best = Math.max(best, cur); } else cur = 0; }); return best; }
  function badges(D) {
    var daily = D.daily, ws = D.ws, goal = S.me.goal_weight_kg ? +S.me.goal_weight_kg : null;
    var logged = function (d) { return d.meals > 0 || d.move_min > 0 || d.water != null || d.energy != null; };
    var streak = runMax(daily, logged), anyLog = daily.some(logged);
    var onPlan = runMax(daily, function (d) { return d.on_plan > 0 && d.off_plan === 0 && d.skipped === 0; });
    var wt = (S.target && S.target.water_l) || 2.5, water = runMax(daily, function (d) { return d.water != null && +d.water >= wt; });
    var sleep = runMax(daily, function (d) { return d.sleep != null && +d.sleep >= 7; });
    var active = 0; for (var i = 6; i < daily.length; i++) { var s = 0; for (var j = i - 6; j <= i; j++) s += daily[j].move_min || 0; active = Math.max(active, s); }
    var lost = ws.length > 1 ? +ws[0].weight_kg - Math.min.apply(0, ws.map(function (m) { return +m.weight_kg; })) : 0;
    var half = goal && ws.length > 1 && +ws[0].weight_kg > goal ? (+ws[0].weight_kg - +ws[ws.length - 1].weight_kg) / (+ws[0].weight_kg - goal) >= 0.5 : false;
    var reached = goal && ws.length > 1 && +ws[ws.length - 1].weight_kg <= goal;
    return [
      { n: 'First log', ic: 'star', got: anyLog, how: 'Log anything' }, { n: '3-day streak', ic: 'flame', got: streak >= 3, how: 'Log 3 days in a row' }, { n: '7-day streak', ic: 'flame', got: streak >= 7, how: 'Log 7 days in a row' },
      { n: '30-day streak', ic: 'flame', got: streak >= 30, how: 'Log 30 days in a row' }, { n: 'On plan 3 days', ic: 'check', got: onPlan >= 3, how: '3 days fully on plan' }, { n: 'On plan 7 days', ic: 'check', got: onPlan >= 7, how: 'A full week on plan' },
      { n: 'Hydrated week', ic: 'drop', got: water >= 7, how: 'Hit water 7 days running' }, { n: 'Well rested', ic: 'moon', got: sleep >= 7, how: '7+ hours for 7 nights' }, { n: '150 active minutes', ic: 'activity', got: active >= 150, how: '150 minutes in 7 days' },
      { n: 'Second weigh-in', ic: 'scale', got: ws.length >= 2, how: 'Weigh in twice' }, { n: 'First kilo', ic: 'trend', got: lost >= 1, how: 'Down 1 kg from start' }, { n: 'Halfway there', ic: 'target', got: half, how: 'Half way to your goal' },
      { n: 'Goal reached', ic: 'trophy', got: !!reached, how: 'Reach your goal weight' }
    ];
  }
  function badgesView(D) {
    var B = badges(D), got = B.filter(function (b) { return b.got; }).length;
    $('pv').innerHTML = card('Badges', '<div class="mbar" style="height:8px;margin-bottom:14px"><b style="width:' + got / B.length * 100 + '%;background:var(--gold)"></b></div><div class="badges">' + B.map(function (b, i) { return '<div class="bdg' + (b.got ? '' : ' off') + '" data-b="' + i + '"><span class="md">' + I(b.ic) + '</span><b>' + esc(b.n) + '</b>' + (b.got ? '<span class="xs" style="color:var(--pri);font-weight:700">' + I('share', 's') + ' Share</span>' : '<span class="xs dim">' + esc(b.how) + '</span>') + '</div>'; }).join('') + '</div>', '<span class="pill gold">' + got + ' / ' + B.length + '</span>');
    on('[data-b]', 'click', function (el) { var b = B[+el.dataset.b]; if (b.got) share(b); });
  }
  function svgCard(b) {
    var prog = esc(S.me.program || 'Get Lehenga Ready'), icon = I(b.ic).replace('<svg class="i "', '<svg x="440" y="300" width="200" height="200" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"');
    return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0E6B5C"/><stop offset="1" stop-color="#083A32"/></linearGradient></defs>' +
      '<rect width="1080" height="1080" fill="url(#g)"/><circle cx="960" cy="120" r="220" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="6"/><circle cx="120" cy="980" r="180" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="6"/>' +
      '<circle cx="540" cy="400" r="190" fill="rgba(255,255,255,.08)" stroke="#E29A2E" stroke-width="18"/>' + icon +
      '<text x="540" y="720" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="78" font-weight="800" fill="#fff">' + esc(b.n) + '</text>' +
      '<text x="540" y="800" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="40" fill="rgba(255,255,255,.8)">Badge earned on ' + prog + '</text>' +
      '<text x="540" y="990" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="rgba(255,255,255,.55)">' + U.dt(A.today()) + '</text></svg>';
  }
  function toPng(svg) {
    return new Promise(function (res, rej) {
      var img = new Image(); img.onload = function () { var c = document.createElement('canvas'); c.width = c.height = 1080; c.getContext('2d').drawImage(img, 0, 0); c.toBlob(function (bl) { bl ? res(bl) : rej(new Error('Image failed')); }, 'image/png'); };
      img.onerror = function () { rej(new Error('Image failed')); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  function share(b) {
    var prog = S.me.program || 'Get Lehenga Ready', text = 'I earned the "' + b.n + '" badge on ' + prog + '!', svg = svgCard(b);
    var enc = encodeURIComponent(text);
    U.open(U.dhead('Share badge') + '<div class="sharebox">' + svg.replace('width="1080" height="1080" ', '') + '</div>' +
      '<div class="xs dim">Shows only the badge name and programme.</div>' +
      '<div class="sharegrid"><button class="btn pri" id="bShare">' + I('share', 's') + 'Share image</button><button class="btn" id="bSave">' + I('download', 's') + 'Save image</button>' +
      '<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=' + enc + '">WhatsApp</a><a class="btn" target="_blank" rel="noopener noreferrer" href="https://x.com/intent/post?text=' + enc + '">X</a>' +
      '<a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(location.origin + location.pathname) + '&quote=' + enc + '">Facebook</a><a class="btn" target="_blank" rel="noopener noreferrer" href="https://www.linkedin.com/feed/?shareActive=true&text=' + enc + '">LinkedIn</a></div>', { center: true }, function () {
      $('bSave').onclick = async function () { try { var bl = await toPng(svg), a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = b.n.replace(/\W+/g, '-').toLowerCase() + '.png'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000); } catch (e) { A.fail(e); } };
      $('bShare').onclick = async function () {
        try {
          var bl = await toPng(svg), f = new File([bl], 'badge.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: text, title: b.n });
          else if (navigator.share) await navigator.share({ text: text, title: b.n });
          else $('bSave').click();
        } catch (e) { if (e && e.name !== 'AbortError') A.fail(e); }
      };
    });
  }

  /* ---------- Me ---------- */
  var KIND = [['access', 'A copy of my data'], ['correction', 'Correct my data'], ['erasure', 'Delete my data'], ['grievance', 'Raise a complaint'], ['nominate', 'Nominate someone']];
  var KL = {}; KIND.forEach(function (k) { KL[k[0]] = k[1]; }); KL.withdraw_consent = 'Consent withdrawn';
  var PR = [['wedding_function', 'Wedding function'], ['travel', 'Travel'], ['illness', 'Illness'], ['family', 'Family'], ['work', 'Work'], ['other', 'Other']];
  A.views.me = async function () {
    var r = await Promise.all([q(sb.from('consents').select('*, consent_notices(version, body)').eq('client_id', A.cid()).order('granted_at', { ascending: false })), q(sb.from('data_requests').select('*').eq('client_id', A.cid()).order('received_at', { ascending: false })), q(sb.from('pauses').select('*').eq('client_id', A.cid()).gte('ends_on', A.today()).order('starts_on'))]);
    var cons = r[0] || [], reqs = r[1] || [], ps = r[2] || [], me = S.me, tg = S.target, PRL = {}; PR.forEach(function (x) { PRL[x[0]] = x[1]; });
    var PURP = { coaching_core: 'Coaching', health_disclosure: 'Health information', community: 'Community', progress_photos: 'Progress photos', testimonial_use: 'Testimonials' };
    var RS = { open: ['Received', 'gold'], in_progress: ['In progress', 'blue'], closed: ['Closed', 'pri'] };
    $('main').innerHTML =
      '<div class="card"><div class="row nw">' + U.av(me.full_name, 'l') + '<div><h2>' + esc(me.full_name) + '</h2><div class="sm dim">' + esc(me.email || S.user.email) + '</div><div class="row" style="margin-top:6px"><span class="pill pri">' + esc(me.program || '') + '</span>' + (me.event_date ? '<span class="pill">' + esc(A.evName().replace(/^./, function (c) { return c.toUpperCase(); })) + ' · ' + U.dshort(me.event_date) + '</span>' : '') + '</div></div></div></div>' +
      card('Your coach', '<a class="row nw" href="#/messages">' + U.av(me.coach_name || 'Coach') + '<div class="sp"><b>' + esc(me.coach_name || '—') + '</b><div class="sm dim">' + esc(me.coach_credentials || '') + '</div></div>' + I('chat') + '</a>') +
      (tg ? card('Daily targets', '<div class="mstats"><div><b>' + U.n0(tg.kcal) + '</b><span>kcal</span></div><div><b>' + tg.protein_g + '</b><span>protein g</span></div><div><b>' + (tg.water_l || '—') + '</b><span>water L</span></div><div><b>' + (tg.steps_per_day ? U.n0(tg.steps_per_day) : '—') + '</b><span>steps</span></div></div><div class="xs dim" style="margin-top:8px">Set by your coach on ' + U.dt(tg.created_at) + ' ' + cite('ICMR_NIN_2020') + '</div>') : '') +
      card('Breaks', ps.length ? '<div class="feed">' + ps.map(function (p) { return '<div class="it"><span class="ic tone-gold">' + I('pause', 's') + '</span><div class="sp"><b>' + esc(PRL[p.reason]) + '</b><div class="xs dim">' + U.dshort(p.starts_on) + ' – ' + U.dt(p.ends_on) + (p.note ? ' · ' + esc(p.note) : '') + '</div></div>' + (p.created_by === S.user.id ? '<button class="btn ghost sm ic" data-pdel="' + p.id + '" aria-label="Remove">' + I('x', 's') + '</button>' : '') + '</div>'; }).join('') + '</div>' : '<div class="empty sm">No breaks planned</div>', '<button class="btn sm" id="pAdd">' + I('plus', 's') + 'Plan a break</button>') +
      card('Privacy', '<div class="feed">' + cons.map(function (c) { return '<div class="it"><span class="ic tone-' + (c.withdrawn_at ? 'red' : 'pri') + '">' + I(c.withdrawn_at ? 'x' : 'check', 's') + '</span><div class="sp"><b>' + esc(PURP[c.purpose] || c.purpose) + '</b><div class="xs dim">' + (c.withdrawn_at ? 'Withdrawn ' + U.dt(c.withdrawn_at) : 'Given ' + U.dt(c.granted_at)) + ' · v' + esc(c.consent_notices ? c.consent_notices.version : '') + '</div></div><button class="btn ghost sm" data-read="' + c.id + '">Read</button>' + (c.withdrawn_at ? '' : '<button class="btn ghost sm" data-wd="' + c.id + '" data-p="' + c.purpose + '" style="color:var(--red)">Withdraw</button>') + '</div>'; }).join('') + '</div>' +
        '<h3 style="margin:14px 0 6px">Your requests</h3>' + (reqs.length ? '<div class="feed">' + reqs.map(function (x) { var s = RS[x.status]; return '<div class="it"><div class="sp"><b>' + esc(KL[x.kind] || x.kind) + '</b><div class="xs dim">' + U.dt(x.received_at) + (x.resolution ? ' · ' + esc(x.resolution) : '') + '</div></div><span class="pill ' + s[1] + '">' + s[0] + '</span></div>'; }).join('') + '</div>' : '<div class="sm dim">None</div>'),
        '<button class="btn sm" id="rAdd">' + I('shield', 's') + 'Make a request</button>') +
      card('', '<div class="stack"><button class="btn" id="pwC">' + I('lock', 's') + 'Change password</button><button class="btn danger" id="so">' + I('logout', 's') + 'Sign out</button></div>') +
      '<p class="xs dim" style="text-align:center;padding:4px 10px">General wellness coaching. Not medical advice, diagnosis or treatment. For any health concern, consult a registered medical practitioner.</p>';
    $('so').onclick = A.signOut;
    $('pwC').onclick = function () {
      U.open(U.dhead('Change password') + '<label class="f">New password<input id="np1" type="password" minlength="10" autocomplete="new-password"></label><label class="f">Confirm<input id="np2" type="password" minlength="10" autocomplete="new-password"></label>' + A.foot('npGo'), { center: true }, function () {
        $('npGo').onclick = async function () { var a = $('np1').value; if (a.length < 10) return U.toast('At least 10 characters', true); if (a !== $('np2').value) return U.toast('Passwords do not match', true); var x = await sb.auth.updateUser({ password: a }); if (x.error) return A.fail(x.error); U.close(); U.toast('Password changed'); };
      });
    };
    $('pAdd').onclick = function () {
      var t = A.today();
      U.open(U.dhead('Plan a break') + '<div class="grid g2"><label class="f">From<input id="bA" type="date" value="' + t + '" min="' + t + '"></label><label class="f">To<input id="bB" type="date" min="' + t + '"></label></div><label class="f">Reason<select id="bR">' + U.opt(PR) + '</select></label><label class="f">Note for your coach<input id="bN"></label>' + A.foot('bGo'), { center: true }, function () {
        $('bGo').onclick = async function () { if (!val('bA') || !val('bB')) return U.toast('Choose both dates', true); if (await q(sb.from('pauses').insert({ client_id: A.cid(), starts_on: val('bA'), ends_on: val('bB'), reason: val('bR'), note: val('bN') }))) { U.close(); U.toast('Break saved'); A.views.me(); } };
      });
    };
    on('[data-pdel]', 'click', async function (b) { if (await q(sb.from('pauses').delete().eq('id', b.dataset.pdel))) A.views.me(); });
    on('[data-read]', 'click', function (b) { var c = cons.find(function (x) { return x.id === b.dataset.read; }); U.open(U.dhead((PURP[c.purpose] || c.purpose) + ' · v' + (c.consent_notices ? c.consent_notices.version : '')) + '<div class="notice" style="max-height:none">' + esc(c.consent_notices ? c.consent_notices.body : '') + '</div>'); });
    on('[data-wd]', 'click', function (b) {
      var p = b.dataset.p, msg = p === 'coaching_core' ? 'Coaching stops, your plan is withdrawn and your data is queued for deletion.' : p === 'community' ? 'Your display name, posts and RSVPs are removed now.' : 'Your health information is deleted now.';
      U.confirm('Withdraw consent?', msg, 'Withdraw', true).then(async function (ok) {
        if (ok && await q(sb.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', b.dataset.wd))) { U.toast('Consent withdrawn'); if (p === 'coaching_core') location.reload(); else A.views.me(); }
      });
    });
    $('rAdd').onclick = function () {
      U.open(U.dhead('Make a request') + '<label class="f">Request<select id="rK">' + U.opt(KIND) + '</select></label><label class="f">Details<textarea id="rD" rows="4"></textarea></label>' + cite('DPDP_2023') + A.foot('rGo', 'Send'), { center: true }, function () {
        $('rGo').onclick = async function () { if (await q(sb.from('data_requests').insert({ client_id: A.cid(), kind: val('rK'), details: val('rD') }))) { U.close(); U.toast('Request sent'); A.views.me(); } };
      });
    };
  };
})();
