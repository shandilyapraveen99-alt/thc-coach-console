/* UI kit: helpers, icons, charts, overlays */
(function (root) {
  'use strict';
  var P = {
    home: ['M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    users: ['c9,7,4', 'M2 21v-1a6 6 0 0 1 12 0v1', 'M16 3.1a4 4 0 0 1 0 7.8', 'M22 21v-1a6 6 0 0 0-4-5.7'],
    userplus: ['c9,7,4', 'M2 21v-1a6 6 0 0 1 12 0v1', 'M19 8v6', 'M16 11h6'],
    user: ['c12,8,4', 'M4 21v-1a8 8 0 0 1 16 0v1'],
    utensils: ['M4 3v8a3 3 0 0 0 6 0V3', 'M7 3v18', 'M17 3c-2 0-3 2-3 5s1 4 3 4v9'],
    layers: ['M12 3 2 8l10 5 10-5z', 'M2 13l10 5 10-5'],
    activity: ['M3 12h4l3-8 4 16 3-8h4'],
    book: ['M2 5a2 2 0 0 1 2-2h6v18H4a2 2 0 0 1-2-2z', 'M22 5a2 2 0 0 0-2-2h-6v18h6a2 2 0 0 0 2-2z'],
    shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
    search: ['c11,11,7', 'M20 20l-4-4'],
    plus: ['M12 5v14', 'M5 12h14'],
    logout: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'M10 17l5-5-5-5', 'M15 12H3'],
    chat: ['M21 12a9 9 0 0 1-13.5 7.8L3 21l1.2-4.5A9 9 0 1 1 21 12z'],
    phone: ['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z'],
    chevl: ['M15 18l-6-6 6-6'], chevr: ['M9 18l6-6-6-6'], chevd: ['M6 9l6 6 6-6'],
    check: ['M20 6 9 17l-5-5'], x: ['M18 6 6 18', 'M6 6l12 12'],
    alert: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'],
    flame: ['M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-2 3-4 3 0-2-1-4-2-6-2 4-4 7-4 12 0 4 3 7 7 7z'],
    scale: ['r3,4,18,16,3', 'M8 10a4 4 0 0 1 8 0', 'M12 10l2-2'],
    cal: ['r3,5,18,16,2', 'M16 3v4', 'M8 3v4', 'M3 10h18'],
    note: ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z', 'M14 3v6h6', 'M8 13h8', 'M8 17h5'],
    heart: ['M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z'],
    drop: ['M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z'],
    moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
    copy: ['r9,9,13,13,2', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
    edit: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
    send: ['M22 2 11 13', 'M22 2l-7 20-4-9-9-4z'],
    lock: ['r4,11,16,10,2', 'M8 11V7a4 4 0 0 1 8 0v4'],
    unlock: ['r4,11,16,10,2', 'M8 11V7a4 4 0 0 1 7.5-2'],
    target: ['c12,12,9', 'c12,12,5', 'c12,12,1'],
    trend: ['M3 17l6-6 4 4 8-8', 'M14 7h7v7'],
    pause: ['M8 5v14', 'M16 5v14'],
    clip: ['r8,2,8,4,1', 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'],
    info: ['c12,12,9', 'M12 16v-4', 'M12 8h.01'],
    db: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
    leaf: ['M5 19c0-8 6-14 14-14 0 8-6 14-14 14z', 'M5 19l8-8'],
    star: ['M12 3l2.8 5.6 6.2.9-4.5 4.4 1 6.1L12 17.1 6.5 20l1-6.1L3 9.5l6.2-.9z'],
    clock: ['c12,12,9', 'M12 7v5l3 2'],
    download: ['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14'],
    filter: ['M3 5h18l-7 8v6l-4 2v-8z'],
    camera: ['M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'c12,13,4'],
    store: ['M3 9l1.5-5h15L21 9', 'M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z', 'M5 13v8h14v-8', 'M10 21v-5h4v5'],
    pin: ['M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z', 'c12,9,2.5'],
    bar: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2'],
    award: ['c12,9,6', 'M8.5 14 7 22l5-3 5 3-1.5-8'],
    share: ['c18,5,3', 'c6,12,3', 'c18,19,3', 'M8.6 13.5l6.8 4', 'M15.4 6.5l-6.8 4'],
    trophy: ['M8 21h8', 'M12 17v4', 'M7 4h10v5a5 5 0 0 1-10 0z', 'M17 5h3v2a3 3 0 0 1-3 3', 'M7 5H4v2a3 3 0 0 0 3 3'],
    plane: ['M10.5 13.5 3 11l1.5-1.5 8 1L17 6a2 2 0 0 1 3 3l-4.5 4.5 1 8L15 23l-2.5-7.5-3 3V21l-1.5 1-1-3-3-1 1-1.5h2.5l3-3z'],
    bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.9 1.9 0 0 0 3.4 0'],
    flag: ['M4 22V4', 'M4 4h13l-2 4 2 4H4']
  };
  function icon(n, cls) {
    var s = '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">';
    (P[n] || []).forEach(function (d) {
      if (d[0] === 'c') { var a = d.slice(1).split(','); s += '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="' + a[2] + '"/>'; }
      else if (d[0] === 'r') { var b = d.slice(1).split(','); s += '<rect x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '" rx="' + b[4] + '"/>'; }
      else s += '<path d="' + d + '"/>';
    });
    return s + '</svg>';
  }

  function $(id) { return document.getElementById(id); }
  function esc(v) { return v == null ? '' : String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n0(v) { return v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-IN'); }
  function n1(v) { return v == null || isNaN(v) ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-IN'); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function d8(s) { var d = new Date(String(s).length === 10 ? s + 'T00:00:00' : s); return d; }
  function dt(s) { if (!s) return '—'; var d = d8(s); return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); }
  function dshort(s) { if (!s) return '—'; var d = d8(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
  function dtime(s) { if (!s) return '—'; var d = d8(s); return d.getDate() + ' ' + MON[d.getMonth()] + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }
  function ago(s) {
    if (!s) return 'Never'; var d = (Date.now() - d8(s).getTime()) / 864e5;
    if (String(s).length === 10) { var t = Math.round((d8(istToday()) - d8(s)) / 864e5); return t <= 0 ? 'Today' : t === 1 ? 'Yesterday' : t + ' days ago'; }
    if (d < 1 / 24) return 'Just now'; if (d < 1) return Math.round(d * 24) + ' h ago'; if (d < 2) return 'Yesterday'; return Math.round(d) + ' days ago';
  }
  function istToday() { return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); }
  function addDays(iso, k) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); }
  function monday(iso) { var d = new Date(iso + 'T00:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)); }
  var AVC = ['#0E6B5C', '#3F51B5', '#B5476B', '#9A6413', '#2F7FA3', '#6A4FB0', '#4C7A34'];
  function av(name, cls) {
    var s = String(name || '?'), h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var ini = s.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
    return '<span class="av ' + (cls || '') + '" style="background:' + AVC[h % AVC.length] + '">' + esc(ini) + '</span>';
  }
  function toast(msg, bad) { var t = $('toast'); t.innerHTML = icon(bad ? 'alert' : 'check', 's') + esc(msg); t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, bad ? 6000 : 2400); }
  function opt(list, sel) { return list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join(''); }
  function val(id, scope) { var el = (scope || document).querySelector('#' + id); if (!el) return null; if (el.type === 'checkbox') return el.checked; var v = String(el.value).trim(); return v === '' ? null : v; }
  function num(id, scope) { var v = val(id, scope); return v == null ? null : Number(v); }

  /* overlays: drawer (side) or dialog (center) */
  function open(html, opts, onOpen) {
    opts = opts || {}; var L = $('layer');
    L.innerHTML = '<div class="scrim' + (opts.center ? ' center' : '') + '"><div class="drawer" role="dialog" aria-modal="true">' + html + '</div></div>';
    var sc = L.firstChild; sc.addEventListener('mousedown', function (e) { if (e.target === sc) close(); });
    [].forEach.call(L.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', close); });
    var f = L.querySelector('input,select,textarea'); if (f) setTimeout(function () { f.focus(); }, 30);
    if (onOpen) onOpen(L.querySelector('.drawer'));
  }
  function close() { $('layer').innerHTML = ''; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  function dhead(t) { return '<div class="dh"><h2>' + esc(t) + '</h2><button class="btn ghost ic sm" data-close aria-label="Close">' + icon('x') + '</button></div>'; }
  function confirmBox(title, body, okLabel, danger) {
    return new Promise(function (res) {
      open(dhead(title) + (body ? '<p class="mut">' + body + '</p>' : '') + '<div class="row" style="justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn ' + (danger ? 'danger' : 'pri') + '" id="cfOk">' + esc(okLabel) + '</button></div>', { center: true }, function () {
        $('cfOk').onclick = function () { close(); res(true); };
      });
    });
  }

  /* charts */
  function W(el) { return Math.max(280, Math.floor(el.clientWidth || 600)); }
  function bars(el, data, o) { // data: [{l, v, t (target)}]
    o = o || {}; var w = W(el), h = o.h || 220, pl = 36, pb = 22, pt = 10, iw = w - pl - 8, ih = h - pb - pt;
    var max = Math.max.apply(0, data.map(function (d) { return Math.max(d.v || 0, d.t || 0); }).concat([o.min || 1])) * 1.1;
    var bw = iw / data.length, s = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" style="height:' + h + 'px" role="img">';
    for (var g = 0; g <= 4; g++) { var y = pt + ih - ih * g / 4; s += '<line x1="' + pl + '" x2="' + (w - 8) + '" y1="' + y + '" y2="' + y + '" stroke="#EEF0F2"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + n0(max * g / 4) + '</text>'; }
    data.forEach(function (d, i) {
      var x = pl + i * bw + bw * .18, bh = d.v ? ih * d.v / max : 0, col = d.c || (d.t && d.v > d.t * 1.05 ? '#E29A2E' : '#0E6B5C');
      if (d.v) s += '<rect x="' + x.toFixed(1) + '" y="' + (pt + ih - bh).toFixed(1) + '" width="' + (bw * .64).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" fill="' + col + '"><title>' + esc(d.l) + ': ' + n0(d.v) + (o.unit || '') + '</title></rect>';
      if (i % Math.ceil(data.length / 10) === 0) s += '<text x="' + (x + bw * .32).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle">' + esc(d.l) + '</text>';
    });
    var t = data.find(function (d) { return d.t; });
    if (t) { var ty = pt + ih - ih * t.t / max; s += '<line x1="' + pl + '" x2="' + (w - 8) + '" y1="' + ty + '" y2="' + ty + '" stroke="#18212B" stroke-dasharray="4 4" stroke-width="1.2"/>'; }
    el.innerHTML = s + '</svg>';
  }
  function line(el, pts, o) { // pts: [{x: iso, y}], o.goal
    o = o || {}; var w = W(el), h = o.h || 220, pl = 40, pb = 22, pt = 12, iw = w - pl - 12, ih = h - pb - pt;
    var P2 = pts.filter(function (p) { return p.y != null; }); if (P2.length < 1) { el.innerHTML = '<div class="empty">' + icon('scale', 'l') + 'No entries yet</div>'; return; }
    var ys = P2.map(function (p) { return +p.y; }); if (o.goal) ys.push(+o.goal);
    var y0 = Math.floor(Math.min.apply(0, ys) - 1), y1 = Math.ceil(Math.max.apply(0, ys) + 1);
    var xs = P2.map(function (p) { return d8(p.x).getTime(); }), x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs.concat([o.xEnd ? d8(o.xEnd).getTime() : x0]));
    function X(v) { return pl + (x1 === x0 ? iw / 2 : iw * (v - x0) / (x1 - x0)); } function Y(v) { return pt + ih - ih * (v - y0) / (y1 - y0); }
    var s = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" style="height:' + h + 'px" role="img">';
    for (var g = 0; g <= 4; g++) { var vv = y0 + (y1 - y0) * g / 4, y = Y(vv); s += '<line x1="' + pl + '" x2="' + (w - 12) + '" y1="' + y + '" y2="' + y + '" stroke="#EEF0F2"/><text x="' + (pl - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + n1(vv) + '</text>'; }
    if (o.goal) { var gy = Y(o.goal); s += '<line x1="' + pl + '" x2="' + (w - 12) + '" y1="' + gy + '" y2="' + gy + '" stroke="#E29A2E" stroke-dasharray="5 4" stroke-width="1.5"/><text x="' + (w - 14) + '" y="' + (gy - 6) + '" text-anchor="end" style="fill:#9A6413;font-weight:700">Goal ' + n1(o.goal) + '</text>'; }
    var d = P2.map(function (p, i) { return (i ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(+p.y).toFixed(1); }).join(' ');
    s += '<path d="' + d + ' L' + X(xs[xs.length - 1]).toFixed(1) + ' ' + (pt + ih) + ' L' + X(xs[0]).toFixed(1) + ' ' + (pt + ih) + 'Z" fill="rgba(14,107,92,.08)"/>';
    s += '<path d="' + d + '" fill="none" stroke="#0E6B5C" stroke-width="2.4" stroke-linejoin="round"/>';
    P2.forEach(function (p, i) { s += '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(+p.y).toFixed(1) + '" r="4" fill="#fff" stroke="#0E6B5C" stroke-width="2"><title>' + dshort(p.x) + ': ' + n1(p.y) + (o.unit || '') + '</title></circle>'; });
    [0, P2.length - 1].filter(function (v, i, a) { return a.indexOf(v) === i && (i === 0 || X(xs[v]) - X(xs[0]) > 70); }).forEach(function (i) { s += '<text x="' + X(xs[i]).toFixed(1) + '" y="' + (h - 6) + '" text-anchor="' + (i ? 'end' : 'start') + '">' + dshort(P2[i].x) + '</text>'; });
    el.innerHTML = s + '</svg>';
  }
  function ring(pct, col, label) {
    var p = Math.max(0, Math.min(100, pct || 0)), c = 2 * Math.PI * 26;
    return '<div class="ring"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="none" stroke="#E9ECEF" stroke-width="7"/><circle cx="32" cy="32" r="26" fill="none" stroke="' + (col || '#0E6B5C') + '" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + (c * p / 100).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg><span>' + (label != null ? label : Math.round(p) + '%') + '</span></div>';
  }
  function journey(start, cur, goal) {
    if (start == null || cur == null) return '<span class="dim">—</span>';
    var g = goal == null ? null : +goal, tot = g == null ? 0 : start - g, done = start - cur, pct = tot > 0 ? Math.max(0, Math.min(100, done / tot * 100)) : 0;
    return '<div><div class="jbar"><b style="width:' + pct + '%"></b><i style="left:' + pct + '%"></i></div><div class="jlab"><span>' + n1(start) + '</span><span><b style="color:var(--ink)">' + n1(cur) + '</b></span><span>' + (g == null ? '—' : n1(g)) + ' kg</span></div></div>';
  }

  root.UI = { icon: icon, $: $, esc: esc, n0: n0, n1: n1, dt: dt, dshort: dshort, dtime: dtime, ago: ago, istToday: istToday, addDays: addDays, monday: monday,
    av: av, toast: toast, opt: opt, val: val, num: num, open: open, close: close, dhead: dhead, confirm: confirmBox, bars: bars, line: line, ring: ring, journey: journey };
})(this);
