/* Admin: team, food database, data requests, retention, audit log */
(function () {
  'use strict';
  var A = window.APP, U = window.UI, sb = A.sb, S = A.S, q = A.q, $ = U.$, esc = U.esc, I = U.icon, on = A.on, val = U.val;
  var T = [['team', 'Team'], ['foods', 'Food database'], ['requests', 'Data requests'], ['retention', 'Retention'], ['audit', 'Audit log']];
  var KIND = { access: 'Access', correction: 'Correction', erasure: 'Erasure', withdraw_consent: 'Consent withdrawn', grievance: 'Grievance', nominate: 'Nomination' };
  var RS = { open: ['Open', 'gold'], in_progress: ['In progress', 'blue'], closed: ['Closed', 'pri'] };

  A.views.admin = async function (tab) {
    $('main').innerHTML = '<div class="head"><h1>Admin</h1></div><nav class="tabs" style="margin-top:0">' + T.map(function (t) { return '<a href="#/admin/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav><div id="tab"></div>';
    await ({ team: team, foods: foods, requests: requests, retention: retention, audit: audit }[tab] || team)();
  };

  async function team() {
    var p = await q(sb.from('profiles').select('*').order('role').order('full_name')); if (!p) return;
    $('tab').innerHTML = '<div class="card" style="padding:0"><div class="tw"><table><thead><tr><th>Person</th><th>Role</th><th>Credentials</th><th></th></tr></thead><tbody>' + p.map(function (u) {
      return '<tr><td><div class="row nw">' + U.av(u.full_name || u.email) + '<div><b>' + esc(u.full_name || '—') + '</b><div class="xs dim">' + esc(u.email) + '</div></div></div></td>' +
        '<td style="width:150px"><select data-role="' + u.id + '"' + (u.id === S.me.id ? ' disabled' : '') + '>' + U.opt([['client', 'Client'], ['coach', 'Coach'], ['admin', 'Admin']], u.role) + '</select></td>' +
        '<td><input data-cred="' + u.id + '" value="' + esc(u.credentials) + '" placeholder="Certification"></td><td style="width:90px"><button class="btn sm" data-save="' + u.id + '">Save</button></td></tr>';
    }).join('') + '</tbody></table></div></div>';
    on('[data-save]', 'click', async function (b) {
      var id = b.dataset.save, row = p.find(function (x) { return x.id === id; });
      var role = document.querySelector('[data-role="' + id + '"]').value;
      if (await q(sb.rpc('set_user_role', { target: id, new_role: id === S.me.id ? row.role : role, cred: document.querySelector('[data-cred="' + id + '"]').value || null }))) U.toast('Saved');
    });
  }

  async function foods() {
    var r = await Promise.all([
      sb.from('foods').select('id', { count: 'exact', head: true }),
      sb.from('foods').select('id', { count: 'exact', head: true }).eq('source_id', 'IFCT_2017'),
      sb.from('foods').select('id', { count: 'exact', head: true }).not('qa_flag', 'is', null)
    ]);
    $('tab').innerHTML = '<div class="grid g3">' + A.kpi('db', 'pri', U.n0(r[0].count || 0), 'Foods loaded') + A.kpi('leaf', 'gold', U.n0(r[1].count || 0), 'IFCT 2017') + A.kpi('alert', 'red', U.n0(r[2].count || 0), 'Flagged to check') + '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-h"><h2>Load or refresh</h2><span class="sp"></span>' + A.src('IFCT_2017') + A.src('USDA_SR28') + '</div>' +
      '<div class="row"><button class="btn pri" id="lf">' + I('download', 's') + 'Load food database</button><span class="sp"></span><span id="lfMsg" class="sm mut"></span></div>' +
      '<div class="mbar" style="margin-top:14px;height:8px"><b id="lfBar" style="width:0"></b></div></div>';
    $('lf').onclick = async function () {
      var b = this; b.disabled = true; $('lfMsg').textContent = 'Downloading';
      try {
        var data = await (await fetch('data/foods.json', { cache: 'no-store' })).json();
        for (var i = 0; i < data.length; i += 500) {
          var r2 = await sb.from('foods').upsert(data.slice(i, i + 500), { onConflict: 'id' }); if (r2.error) throw r2.error;
          var n = Math.min(i + 500, data.length); $('lfMsg').textContent = U.n0(n) + ' / ' + U.n0(data.length); $('lfBar').style.width = (n / data.length * 100) + '%';
        }
        U.toast('Food database loaded'); foods();
      } catch (e) { A.fail(e); $('lfMsg').textContent = 'Stopped'; } finally { b.disabled = false; }
    };
  }

  async function requests() {
    var d = await q(sb.from('data_requests').select('*, clients(full_name, erased_at)').order('received_at', { ascending: false })); if (!d) return;
    $('tab').innerHTML = '<div class="card" style="padding:0"><div class="card-h" style="padding:16px 16px 0"><h2>Requests</h2><span class="pill">' + d.filter(function (x) { return x.status !== 'closed'; }).length + ' open</span><span class="sp"></span>' + A.src('DPDP_2023') + '<button class="btn sm pri" id="drNew">' + I('plus', 's') + 'New request</button></div>' +
      (d.length ? '<div class="tw"><table><thead><tr><th>Received</th><th>Client</th><th>Type</th><th>Status</th><th>Resolution</th><th></th></tr></thead><tbody>' + d.map(function (x) {
        var s = RS[x.status];
        return '<tr><td class="sm">' + U.dtime(x.received_at) + '</td><td><b>' + esc(x.clients ? x.clients.full_name : '—') + '</b>' + (x.details ? '<div class="xs dim">' + esc(x.details) + '</div>' : '') + '</td><td>' + esc(KIND[x.kind]) + '</td><td><span class="pill ' + s[1] + '">' + s[0] + '</span></td><td class="sm">' + esc(x.resolution || '') + '</td>' +
          '<td class="r"><div class="row nw" style="justify-content:flex-end"><button class="btn sm" data-ed="' + x.id + '">' + I('edit', 's') + '</button>' + (x.client_id && x.clients && !x.clients.erased_at && x.status !== 'closed' && (x.kind === 'erasure' || x.kind === 'withdraw_consent') ? '<button class="btn sm danger" data-erase="' + x.client_id + '" data-name="' + esc(x.clients.full_name) + '">Erase</button>' : '') + '</div></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">' + I('shield', 'l') + 'No requests</div>') + '</div>';
    on('[data-ed]', 'click', function (b) {
      var x = d.find(function (r) { return r.id === b.dataset.ed; });
      U.open(U.dhead(KIND[x.kind] + ' request') + '<label class="f">Status<select id="drS">' + U.opt([['open', 'Open'], ['in_progress', 'In progress'], ['closed', 'Closed']], x.status) + '</select></label><label class="f">Resolution<textarea id="drR" rows="4">' + esc(x.resolution) + '</textarea></label>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="drGo">Save</button></div>', { center: true }, function () {
        $('drGo').onclick = async function () { var st = val('drS'); if (await q(sb.from('data_requests').update({ status: st, resolution: val('drR'), handled_by: S.me.id, resolved_at: st === 'closed' ? new Date().toISOString() : null }).eq('id', x.id))) { U.close(); U.toast('Saved'); requests(); } };
      });
    });
    on('[data-erase]', 'click', function (b) {
      U.open(U.dhead('Erase ' + b.dataset.name) + '<div class="alert">' + I('alert', 's') + 'Removes all of this client\'s records from the app. A sealed copy is held for one year, then destroyed.</div>' +
        '<label class="row nw"><input type="checkbox" id="erN"> 48-hour notice sent to the client</label><label class="f">Reason<input id="erWhy" value="Erasure request"></label>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn danger" id="erGo" disabled>Erase permanently</button></div>', { center: true }, function () {
        $('erN').onchange = function () { $('erGo').disabled = !this.checked; };
        $('erGo').onclick = async function () { if (await q(sb.rpc('erase_client', { cid: b.dataset.erase, why: val('erWhy') }))) { U.close(); S.roster = null; U.toast('Client erased'); requests(); } };
      });
    });
    $('drNew').onclick = async function () {
      var cl = await q(sb.from('clients').select('id, full_name').is('erased_at', null).order('full_name')) || [];
      U.open(U.dhead('New request') + '<label class="f">Client<select id="nrC"><option value="">None</option>' + U.opt(cl.map(function (c) { return [c.id, c.full_name]; })) + '</select></label>' +
        '<label class="f">Type<select id="nrK">' + U.opt(Object.keys(KIND).map(function (k) { return [k, KIND[k]]; })) + '</select></label><label class="f">Details<textarea id="nrD" rows="4"></textarea></label>' +
        '<div class="row"><span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="nrGo">Save</button></div>', {}, function () {
        $('nrGo').onclick = async function () { if (await q(sb.from('data_requests').insert({ client_id: val('nrC'), kind: val('nrK'), details: val('nrD') }))) { U.close(); U.toast('Request logged'); requests(); } };
      });
    };
  }

  async function retention() {
    var rs = await q(sb.from('retention_settings').select('*').single()); if (!rs) return;
    var rows = [['users', 'Active programme', 'While enrolled'], ['clock', 'After programme ends', rs.inactive_months + ' months of inactivity, then ' + rs.notice_hours + '-hour notice and erasure'],
      ['x', 'Consent withdrawn', 'Health information removed at once; other records on erasure'], ['lock', 'Sealed copy after erasure', rs.legal_hold_days + ' days, then destroyed'],
      ['clip', 'Audit log', rs.audit_log_days + ' days'], ['note', 'Invoices', '72 months (when billing is added)'], ['cal', 'Automatic sweep', 'Daily, 03:00 IST']];
    $('tab').innerHTML = '<div class="card"><div class="card-h"><h2>Retention schedule</h2><span class="sp"></span>' + A.src('DPDP_2023') + A.src('DPDP_RULES_2025') + '</div><div class="feed">' +
      rows.map(function (r) { return '<div class="it"><span class="ic tone-pri">' + I(r[0], 's') + '</span><div class="sp"><b>' + r[1] + '</b></div><div class="sm" style="text-align:right;max-width:55%">' + esc(r[2]) + '</div></div>'; }).join('') + '</div></div>';
  }

  async function audit() {
    var a = await q(sb.from('audit_log').select('*').order('at', { ascending: false }).limit(300)); if (!a) return;
    var p = await q(sb.from('profiles').select('id, full_name, email')) || [], PM = {}; p.forEach(function (x) { PM[x.id] = x.full_name || x.email; });
    var tables = a.map(function (x) { return x.table_name; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort();
    var AC = { INSERT: ['Created', 'pri'], UPDATE: ['Changed', 'blue'], DELETE: ['Deleted', 'red'] };
    $('tab').innerHTML = '<div class="card" style="padding:0"><div class="card-h" style="padding:16px 16px 0"><h2>Last 300 changes</h2><span class="sp"></span><select id="auT" style="width:auto;height:34px"><option value="">All tables</option>' + U.opt(tables) + '</select></div><div class="tw" id="auL"></div></div>';
    function draw() {
      var t = val('auT'), L = a.filter(function (x) { return !t || x.table_name === t; });
      $('auL').innerHTML = '<table><thead><tr><th>When</th><th>Who</th><th>Record</th><th>Action</th><th>Fields</th></tr></thead><tbody>' + L.map(function (x) {
        var ac = AC[x.action] || [x.action, ''];
        return '<tr><td class="sm">' + U.dtime(x.at) + '</td><td class="sm">' + esc(x.actor ? PM[x.actor] || 'User' : 'System') + '</td><td class="sm">' + esc(x.table_name.replace(/_/g, ' ')) + '</td><td><span class="pill ' + ac[1] + '">' + ac[0] + '</span></td><td class="xs dim">' + esc((x.changed_columns || []).slice(0, 6).join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table>';
    }
    $('auT').onchange = draw; draw();
  }
})();
