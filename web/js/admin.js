/* Admin: team, food database, data requests, retention, audit log */
(function () {
  'use strict';
  var A = window.APP, U = window.UI, sb = A.sb, S = A.S, q = A.q, $ = U.$, esc = U.esc, I = U.icon, on = A.on, val = U.val;
  var T = [['team', 'Team'], ['market', 'Marketplace'], ['moderation', 'Community'], ['foods', 'Food database'], ['requests', 'Data requests'], ['retention', 'Retention'], ['audit', 'Audit log']];
  var KIND = { access: 'Access', correction: 'Correction', erasure: 'Erasure', withdraw_consent: 'Consent withdrawn', grievance: 'Grievance', nominate: 'Nomination' };
  var RS = { open: ['Open', 'gold'], in_progress: ['In progress', 'blue'], closed: ['Closed', 'pri'] };

  A.views.admin = async function (tab) {
    $('main').innerHTML = '<div class="head"><h1>Admin</h1></div><nav class="tabs" style="margin-top:0">' + T.map(function (t) { return '<a href="#/admin/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav><div id="tab"></div>';
    await ({ team: team, market: market, moderation: moderation, foods: foods, requests: requests, retention: retention, audit: audit }[tab] || team)();
  };

  /* ---------- Marketplace ---------- */
  var MC = [['scale_body', 'Body scale'], ['scale_kitchen', 'Kitchen scale'], ['restaurant_meal', 'Restaurant meal'], ['nutrition', 'Nutrition product'], ['merchandise', 'Merchandise']];
  var MCL = {}; MC.forEach(function (c) { MCL[c[0]] = c[1]; });
  async function market() {
    var L = await q(sb.from('market_listings').select('*').order('category').order('title')); if (!L) return;
    $('tab').innerHTML = '<div class="card" style="padding:0"><div class="card-h" style="padding:16px 16px 0"><h2>Listings</h2><span class="pill">' + L.filter(function (x) { return x.active; }).length + ' live</span><span class="sp"></span><button class="btn sm pri" id="mkNew">' + I('plus', 's') + 'New listing</button></div>' +
      '<div class="tw"><table><thead><tr><th>Listing</th><th>Category</th><th class="r">Price</th><th>Nutrition</th><th>Checks</th><th>Status</th><th></th></tr></thead><tbody>' + L.map(function (x) {
        var food = x.category === 'restaurant_meal' || x.category === 'nutrition', miss = [];
        if (food && !x.fssai_licence) miss.push('FSSAI'); if (!x.url) miss.push('Link'); if (!x.seller_address) miss.push('Seller address'); if (!x.return_policy && x.category !== 'restaurant_meal') miss.push('Returns');
        return '<tr><td><b>' + esc(x.title) + '</b><div class="xs dim">' + esc(x.seller_name) + (x.city ? ' · ' + esc(x.city) : '') + '</div></td><td class="sm">' + esc(MCL[x.category]) + '</td><td class="r">' + (x.price_inr != null ? '₹' + U.n0(x.price_inr) : '—') + '</td>' +
          '<td class="sm">' + (x.kcal != null ? U.n0(x.kcal) + ' kcal · ' + U.n1(x.protein_g) + ' g P' : '—') + '</td><td>' + (miss.length ? '<span class="pill gold" title="' + esc(miss.join(', ')) + '">' + miss.length + ' missing</span>' : '<span class="pill pri">Complete</span>') + (x.is_sample ? ' <span class="pill">Sample</span>' : '') + '</td>' +
          '<td>' + (x.active ? '<span class="pill pri">Live</span>' : '<span class="pill">Hidden</span>') + '</td><td class="r"><button class="btn sm" data-ed="' + x.id + '">' + I('edit', 's') + '</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';
    $('mkNew').onclick = function () { listing({ active: true, category: 'scale_body' }); };
    on('[data-ed]', 'click', function (b) { listing(L.find(function (x) { return x.id === b.dataset.ed; })); });
  }
  function listing(x) {
    var f = function (id, l, v, t, extra) { return '<label class="f">' + l + '<input id="' + id + '" ' + (t ? 'type="' + t + '" ' : '') + 'value="' + esc(v == null ? '' : v) + '" ' + (extra || '') + '></label>'; };
    U.open(U.dhead(x.id ? 'Edit listing' : 'New listing') + '<label class="f">Category<select id="lC">' + U.opt(MC, x.category) + '</select></label>' + f('lT', 'Title', x.title) +
      '<label class="f">Description<textarea id="lD" rows="3">' + esc(x.description) + '</textarea></label>' +
      '<div class="grid g2">' + f('lS', 'Seller', x.seller_name) + f('lCity', 'City', x.city) + f('lP', 'Price (₹)', x.price_inr, 'number', 'min="0"') + f('lU', 'Seller link (https)', x.url, 'url') + '</div>' +
      f('lA', 'Seller address', x.seller_address) + f('lCt', 'Seller contact / grievance', x.seller_contact) + f('lR', 'Return policy', x.return_policy) +
      '<h3>Nutrition (per serving)</h3><div class="grid g3">' + f('lK', 'kcal', x.kcal, 'number') + f('lPr', 'Protein g', x.protein_g, 'number', 'step="0.1"') + f('lCb', 'Carbs g', x.carb_g, 'number', 'step="0.1"') + f('lF', 'Fat g', x.fat_g, 'number', 'step="0.1"') + f('lFi', 'Fibre g', x.fibre_g, 'number', 'step="0.1"') + f('lSv', 'Serving', x.serving_desc) + '</div>' +
      '<div class="grid g2"><label class="f">Nutrition basis<select id="lB"><option value=""></option>' + U.opt([['declared_by_seller', 'Declared by seller'], ['lab_report', 'Lab report'], ['computed_from_ifct', 'Computed from IFCT']], x.nutrition_basis) + '</select></label>' + f('lL', 'FSSAI licence (14 digits)', x.fssai_licence, '', 'pattern="[0-9]{14}"') + '</div>' +
      '<label class="row nw sm"><input type="checkbox" id="lAc"' + (x.active ? ' checked' : '') + '> Live</label><label class="row nw sm"><input type="checkbox" id="lSm"' + (x.is_sample ? ' checked' : '') + '> Sample listing</label>' +
      '<div class="row">' + (x.id ? '<button class="btn danger" id="lDel">' + I('trash', 's') + 'Delete</button>' : '') + '<span class="sp"></span><button class="btn" data-close>Cancel</button><button class="btn pri" id="lGo">Save</button></div>', {}, function () {
      $('lGo').onclick = async function () {
        var n = function (id) { var v = val(id); return v == null ? null : Number(v); };
        var row = { category: val('lC'), title: val('lT'), description: val('lD'), seller_name: val('lS'), city: val('lCity'), price_inr: n('lP'), url: val('lU'), seller_address: val('lA'), seller_contact: val('lCt'), return_policy: val('lR'),
          kcal: n('lK'), protein_g: n('lPr'), carb_g: n('lCb'), fat_g: n('lF'), fibre_g: n('lFi'), serving_desc: val('lSv'), nutrition_basis: val('lB'), fssai_licence: val('lL'), active: $('lAc').checked, is_sample: $('lSm').checked };
        if (!row.title || !row.seller_name) return U.toast('Title and seller are required', true);
        var r = x.id ? await q(sb.from('market_listings').update(row).eq('id', x.id)) : await q(sb.from('market_listings').insert(row));
        if (r) { U.close(); U.toast('Saved'); market(); }
      };
      if ($('lDel')) $('lDel').onclick = async function () { if (await U.confirm('Delete listing?', '', 'Delete', true) && await q(sb.from('market_listings').delete().eq('id', x.id))) { U.close(); market(); } };
    });
  }

  /* ---------- Community moderation ---------- */
  async function moderation() {
    var r = await Promise.all([q(sb.from('community_reports').select('*').order('created_at', { ascending: false }).limit(200)), q(sb.from('community_posts').select('*, community_profiles(alias, city)').order('created_at', { ascending: false }).limit(100)), q(sb.from('community_events').select('*, community_profiles(alias)').order('starts_at', { ascending: false }).limit(100))]);
    var reps = r[0] || [], posts = r[1] || [], evs = r[2] || [], open = reps.filter(function (x) { return x.status === 'open'; });
    var PM = {}; posts.forEach(function (p) { PM[p.id] = p; }); var EM = {}; evs.forEach(function (e) { EM[e.id] = e; });
    $('tab').innerHTML = '<div class="grid g3">' + A.kpi('flag', open.length ? 'red' : 'pri', open.length, 'Open reports') + A.kpi('note', 'blue', posts.length, 'Recent posts') + A.kpi('pin', 'gold', evs.filter(function (e) { return e.status === 'open' && e.starts_at > new Date().toISOString(); }).length, 'Upcoming activities') + '</div>' +
      '<div class="card" style="margin-top:14px"><div class="card-h"><h2>Reports</h2></div>' + (reps.length ? '<div class="feed">' + reps.map(function (x) {
        var t = x.post_id ? PM[x.post_id] : EM[x.event_id], what = x.post_id ? (t ? t.body : 'Removed post') : (t ? t.title + ' · ' + t.place : 'Removed activity');
        return '<div class="it"><span class="ic tone-' + (x.status === 'open' ? 'red' : 'pri') + '">' + I('flag', 's') + '</span><div class="sp"><b>' + esc(x.reason) + '</b><div class="sm mut clamp2">' + esc(what) + '</div><div class="xs dim">' + U.dtime(x.created_at) + '</div></div>' +
          (t && (t.status === 'visible' || t.status === 'open') ? '<button class="btn sm danger" data-hide="' + (x.post_id ? 'p:' + x.post_id : 'e:' + x.event_id) + '">Hide</button>' : '<span class="pill">Hidden</span>') + (x.status === 'open' ? '<button class="btn sm" data-close-rep="' + x.id + '">Close</button>' : '') + '</div>';
      }).join('') + '</div>' : '<div class="empty sm">No reports</div>') + '</div>' +
      '<div class="card"><div class="card-h"><h2>Recent posts</h2></div><div class="feed">' + posts.map(function (p) { var a = p.community_profiles || {}; return '<div class="it"><div class="sp"><b>' + esc(a.alias || '—') + '</b> <span class="xs dim">' + esc(a.city || '') + ' · ' + U.ago(p.created_at) + '</span><div class="sm">' + esc(p.body) + '</div></div>' + (p.status === 'visible' ? '<button class="btn sm ghost" data-hide="p:' + p.id + '">Hide</button>' : '<button class="btn sm ghost" data-show="p:' + p.id + '">Restore</button>') + '</div>'; }).join('') + '</div></div>';
    on('[data-hide]', 'click', async function (b) { var a = b.dataset.hide.split(':'); if (await q(a[0] === 'p' ? sb.from('community_posts').update({ status: 'hidden' }).eq('id', a[1]) : sb.from('community_events').update({ status: 'hidden' }).eq('id', a[1]))) { U.toast('Hidden'); moderation(); } });
    on('[data-show]', 'click', async function (b) { var a = b.dataset.show.split(':'); if (await q(sb.from('community_posts').update({ status: 'visible' }).eq('id', a[1]))) moderation(); });
    on('[data-close-rep]', 'click', async function (b) { if (await q(sb.from('community_reports').update({ status: 'closed' }).eq('id', b.dataset.closeRep))) moderation(); });
  }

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
      '<div class="mbar" style="margin-top:14px;height:8px"><b id="lfBar" style="width:0"></b></div></div>' +
      '<div class="card"><div class="card-h"><h2>Recipe library</h2><span class="pill" id="rlN"></span><span class="sp"></span>' + A.src('IFCT_2017') + '</div>' +
      '<div class="row"><button class="btn pri" id="rl">' + I('download', 's') + 'Import recipe library</button><span class="sp"></span><span id="rlMsg" class="sm mut"></span></div>' +
      '<div class="mbar" style="margin-top:14px;height:8px"><b id="rlBar" style="width:0"></b></div></div>';
    var rc = await sb.from('recipes').select('id', { count: 'exact', head: true }); $('rlN').textContent = U.n0(rc.count || 0) + ' recipes';
    $('rl').onclick = async function () {
      var b = this; b.disabled = true; $('rlMsg').textContent = 'Downloading';
      try {
        var lib = await (await fetch('data/recipes.json', { cache: 'no-store' })).json(), added = 0, skipped = 0;
        for (var i = 0; i < lib.length; i += 40) {
          var r2 = await sb.rpc('import_recipes', { lib: lib.slice(i, i + 40) }); if (r2.error) throw r2.error;
          added += r2.data[0].added; skipped += r2.data[0].skipped;
          var n = Math.min(i + 40, lib.length); $('rlMsg').textContent = U.n0(n) + ' / ' + U.n0(lib.length); $('rlBar').style.width = (n / lib.length * 100) + '%';
        }
        U.toast(added + ' recipes added for review' + (skipped ? ', ' + skipped + ' already present' : '')); foods();
      } catch (e) { A.fail(e); $('rlMsg').textContent = 'Stopped'; } finally { b.disabled = false; }
    };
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
