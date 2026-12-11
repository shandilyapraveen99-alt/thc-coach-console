/* Client app — Community (leaderboard, wins, city activities) and Shop */
(function () {
  'use strict';
  var A = window.CA, U = window.UI, sb = A.sb, S = A.S, q = A.q, on = A.on, card = A.card, $ = U.$, esc = U.esc, I = U.icon, val = U.val, num = U.num;
  var CT = [['leaderboard', 'Leaderboard'], ['wins', 'Wins'], ['activities', 'Activities'], ['settings', 'Settings']];
  var KIND = { win: ['Win', 'gold', 'trophy'], tip: ['Tip', 'pri', 'leaf'], question: ['Question', 'blue', 'chat'] };

  async function member() {
    var r = await sb.from('community_profiles').select('*').eq('client_id', A.cid()).maybeSingle();
    return r.data || null;
  }

  A.views.community = async function (sub) {
    var me = await member();
    if (!me) return join();
    sub = sub || 'leaderboard';
    $('main').innerHTML = '<div class="seg wide">' + CT.map(function (x) { return '<a href="#/community/' + x[0] + '" class="' + (x[0] === sub ? 'on' : '') + '">' + x[1] + '</a>'; }).join('') + '</div><div id="cv" class="cmain" style="padding:0"></div>';
    await ({ leaderboard: board, wins: wins, activities: events, settings: settings }[sub] || board)(me);
  };

  async function join() {
    var n = (await q(sb.from('consent_notices').select('*').eq('purpose', 'community').order('published_at', { ascending: false }).limit(1)) || [])[0];
    $('main').innerHTML = '<div class="hero" style="flex-direction:column;align-items:flex-start"><div style="font-size:22px;font-weight:800">Train together</div><div class="sub">Leaderboards, wins and activities with others on the programme.</div></div>' +
      card('Join the community', '<div class="notice">' + esc(n ? n.body : '') + '</div>' +
        '<div class="grid g2" style="margin-top:12px"><label class="f">Display name<input id="jA" maxlength="24" pattern="[A-Za-z0-9 ._\\-]{3,24}" required placeholder="e.g. Bride2Be_Ananya"></label><label class="f">City<input id="jC" maxlength="60" required></label></div>' +
        '<label class="row nw sm" style="margin-top:10px"><input type="checkbox" id="jL" checked> Show me on the leaderboard</label>' +
        '<label class="row nw sm" style="font-weight:650"><input type="checkbox" id="jOk"> I agree to the community notice (version ' + esc(n ? n.version : '') + ')</label>' +
        '<button class="btn pri" id="jGo" style="margin-top:10px;width:100%" disabled>Join</button>');
    $('jOk').onchange = function () { $('jGo').disabled = !this.checked; };
    $('jGo').onclick = async function () {
      if (!$('jA').checkValidity()) return $('jA').reportValidity(); if (!$('jC').checkValidity()) return $('jC').reportValidity();
      var c = await sb.from('consents').select('id').eq('client_id', A.cid()).eq('purpose', 'community').is('withdrawn_at', null);
      if (!(c.data && c.data.length) && !(await q(sb.from('consents').insert({ client_id: A.cid(), notice_id: n.id, purpose: 'community', method: 'in_app' })))) return;
      var r = await sb.from('community_profiles').insert({ client_id: A.cid(), alias: val('jA'), city: val('jC'), show_on_leaderboard: $('jL').checked });
      if (r.error) return U.toast(/duplicate|unique/i.test(r.error.message) ? 'That display name is taken' : r.error.message, true);
      U.toast('Welcome to the community'); A.views.community('leaderboard');
    };
  }

  var LB = 'all';
  async function board(me) {
    var rows = await q(sb.rpc('leaderboard', { only_city: LB === 'city' ? me.city : null })) || [];
    var mine = rows.findIndex(function (r) { return r.is_me; });
    $('cv').innerHTML = '<div class="row"><div class="seg"><button data-lb="all" class="' + (LB === 'all' ? 'on' : '') + '">Everyone</button><button data-lb="city" class="' + (LB === 'city' ? 'on' : '') + '">' + esc(me.city || 'My city') + '</button></div><span class="sp"></span>' + (mine >= 0 ? '<span class="pill pri">You: #' + (mine + 1) + '</span>' : '') + '</div>' +
      (rows.length >= 3 ? '<div class="podium">' + [1, 0, 2].map(function (i) { var r = rows[i]; return '<div class="pd p' + (i + 1) + (r.is_me ? ' me' : '') + '">' + U.av(r.alias) + '<b>' + esc(r.alias) + '</b><span>' + r.points + ' pts</span><i>' + (i + 1) + '</i></div>'; }).join('') + '</div>' : '') +
      card('', rows.length ? '<div class="lb">' + rows.map(function (r, i) {
        return '<div class="lbr' + (r.is_me ? ' me' : '') + '"><span class="rk">' + (i + 1) + '</span>' + U.av(r.alias) + '<div class="sp"><b>' + esc(r.alias) + '</b><div class="xs dim">' + esc(r.city || '') + '</div></div>' +
          '<div class="lbm"><span title="Streak">' + I('flame', 's') + r.streak + '</span><span title="Meals on plan, 7 days">' + I('check', 's') + r.on_plan_pct + '%</span><span title="Active minutes, 7 days">' + I('activity', 's') + r.active_min_7d + '</span></div><b class="pts">' + r.points + '</b></div>';
      }).join('') + '</div>' : '<div class="empty">' + I('trophy', 'l') + 'No one here yet</div>', '') +
      '<div class="xs dim" style="text-align:center">Points: streak, meals on plan, active minutes and check-ins over 7 days. No weights are shown.</div>';
    on('[data-lb]', 'click', function (b) { LB = b.dataset.lb; board(me); });
  }

  async function wins(me) {
    var posts = await q(sb.from('community_posts').select('*, community_profiles(alias, city)').eq('status', 'visible').order('created_at', { ascending: false }).limit(60)) || [];
    var ids = posts.map(function (p) { return p.id; }), ch = ids.length ? await q(sb.from('post_cheers').select('post_id, client_id').in('post_id', ids)) || [] : [];
    var cnt = {}, mine = {}; ch.forEach(function (c) { cnt[c.post_id] = (cnt[c.post_id] || 0) + 1; if (c.client_id === me.client_id) mine[c.post_id] = 1; });
    $('cv').innerHTML = card('', '<div class="seg" id="pk">' + Object.keys(KIND).map(function (k, i) { return '<button data-k="' + k + '" class="' + (i ? '' : 'on') + '">' + KIND[k][0] + '</button>'; }).join('') + '</div>' +
        '<textarea id="pB" rows="3" maxlength="600" placeholder="Share a win, a tip or a question" style="margin-top:10px"></textarea><div class="row" style="margin-top:8px"><span class="xs dim">No phone numbers, addresses or health details.</span><span class="sp"></span><button class="btn pri sm" id="pGo">Post</button></div>') +
      (posts.length ? posts.map(function (p) {
        var k = KIND[p.kind], a = p.community_profiles || {};
        return '<div class="card post"><div class="row nw">' + U.av(a.alias || '?') + '<div class="sp"><b>' + esc(a.alias || 'Member') + '</b><div class="xs dim">' + esc(a.city || '') + ' · ' + U.ago(p.created_at) + '</div></div><span class="pill ' + k[1] + '">' + I(k[2], 's') + k[0] + '</span></div>' +
          '<div style="white-space:pre-wrap;margin:10px 0">' + esc(p.body) + '</div><div class="row"><button class="btn sm' + (mine[p.id] ? ' pri' : '') + '" data-ch="' + p.id + '">' + I('heart', 's') + (cnt[p.id] || 0) + '</button><span class="sp"></span>' +
          (p.client_id === me.client_id ? '<button class="btn ghost sm" data-pdel="' + p.id + '">Delete</button>' : '<button class="btn ghost sm" data-rep="' + p.id + '">' + I('flag', 's') + 'Report</button>') + '</div></div>';
      }).join('') : '<div class="card empty">' + I('trophy', 'l') + 'Be the first to share a win</div>');
    var kind = 'win';
    on('[data-k]', 'click', function (b) { kind = b.dataset.k; [].forEach.call($('pk').children, function (x) { x.classList.toggle('on', x === b); }); });
    $('pGo').onclick = async function () { var b = val('pB'); if (!b) return; if (await q(sb.from('community_posts').insert({ client_id: me.client_id, kind: kind, body: b }))) { U.toast('Posted'); wins(me); } };
    on('[data-ch]', 'click', async function (b) { var id = b.dataset.ch; if (mine[id]) await q(sb.from('post_cheers').delete().eq('post_id', id).eq('client_id', me.client_id)); else await q(sb.from('post_cheers').insert({ post_id: id, client_id: me.client_id })); wins(me); });
    on('[data-pdel]', 'click', async function (b) { if (await q(sb.from('community_posts').delete().eq('id', b.dataset.pdel))) wins(me); });
    on('[data-rep]', 'click', function (b) { report({ post_id: b.dataset.rep }); });
  }
  function report(target) {
    U.open(U.dhead('Report') + '<label class="f">Reason<select id="rpR">' + U.opt(['Personal details shared', 'Harassment or abuse', 'Unsafe advice', 'Spam or selling', 'Other']) + '</select></label><label class="f">Details<input id="rpD" maxlength="200"></label>' + A.foot('rpGo', 'Report'), { center: true }, function () {
      $('rpGo').onclick = async function () { if (await q(sb.from('community_reports').insert(Object.assign({ reason: (val('rpR') + (val('rpD') ? ': ' + val('rpD') : '')).slice(0, 300), reporter: S.user.id }, target)))) { U.close(); U.toast('Reported. Our team will review it.'); } };
    });
  }

  async function events(me) {
    var now = new Date().toISOString();
    var ev = await q(sb.from('community_events').select('*, community_profiles(alias)').eq('status', 'open').gte('starts_at', now).order('starts_at').limit(60)) || [];
    var ids = ev.map(function (e) { return e.id; }), rs = ids.length ? await q(sb.from('event_rsvps').select('event_id, client_id').in('event_id', ids)) || [] : [];
    var cnt = {}, going = {}; rs.forEach(function (r) { cnt[r.event_id] = (cnt[r.event_id] || 0) + 1; if (r.client_id === me.client_id) going[r.event_id] = 1; });
    var city = (me.city || '').toLowerCase(), local = ev.filter(function (e) { return e.city.toLowerCase() === city; }), other = ev.filter(function (e) { return e.city.toLowerCase() !== city; });
    function row(e) {
      var d = new Date(e.starts_at), full = e.capacity && (cnt[e.id] || 0) >= e.capacity;
      return '<div class="card evt"><div class="row nw"><div class="evd"><b>' + d.getDate() + '</b><span>' + d.toLocaleDateString('en-IN', { month: 'short' }) + '</span></div><div class="sp"><b>' + esc(e.title) + '</b><div class="xs dim">' + d.toLocaleDateString('en-IN', { weekday: 'short' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + ' · ' + esc(e.city) + '</div></div></div>' +
        '<div class="row sm" style="margin-top:8px">' + I('pin', 's') + esc(e.place) + '</div>' + (e.details ? '<div class="sm mut" style="margin-top:6px;white-space:pre-wrap">' + esc(e.details) + '</div>' : '') +
        '<div class="row" style="margin-top:10px"><span class="pill">' + I('users', 's') + (cnt[e.id] || 0) + (e.capacity ? ' / ' + e.capacity : '') + '</span><span class="xs dim">by ' + esc(e.community_profiles ? e.community_profiles.alias : 'The Health Company') + '</span><span class="sp"></span>' +
        (e.client_id === me.client_id ? '<button class="btn ghost sm" data-cancel="' + e.id + '">Cancel</button>' : '<button class="btn ghost sm ic" data-erep="' + e.id + '" aria-label="Report">' + I('flag', 's') + '</button>') +
        (going[e.id] ? '<button class="btn sm pri" data-leave="' + e.id + '">' + I('check', 's') + 'Going</button>' : '<button class="btn sm" data-go="' + e.id + '"' + (full ? ' disabled' : '') + '>' + (full ? 'Full' : 'Join') + '</button>') + '</div></div>';
    }
    $('cv').innerHTML = '<div class="row"><b>' + esc(me.city || 'Your city') + '</b><span class="sp"></span><button class="btn pri sm" id="evNew">' + I('plus', 's') + 'Plan an activity</button></div>' +
      (local.length ? local.map(row).join('') : '<div class="card empty">' + I('pin', 'l') + 'Nothing planned in ' + esc(me.city || 'your city') + ' yet</div>') +
      (other.length ? '<h3 style="margin:6px 2px 0">Other cities</h3>' + other.map(row).join('') : '') +
      '<div class="xs dim" style="text-align:center">Meet in public places. Tell someone where you are going.</div>';
    on('[data-go]', 'click', async function (b) { if (await q(sb.from('event_rsvps').insert({ event_id: b.dataset.go, client_id: me.client_id }))) { U.toast('You are going'); events(me); } });
    on('[data-leave]', 'click', async function (b) { if (await q(sb.from('event_rsvps').delete().eq('event_id', b.dataset.leave).eq('client_id', me.client_id))) events(me); });
    on('[data-cancel]', 'click', async function (b) { if (await U.confirm('Cancel this activity?', '', 'Cancel activity', true) && await q(sb.from('community_events').update({ status: 'cancelled' }).eq('id', b.dataset.cancel))) events(me); });
    on('[data-erep]', 'click', function (b) { report({ event_id: b.dataset.erep }); });
    $('evNew').onclick = function () {
      var mn = new Date(Date.now() + 3600e3 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      U.open(U.dhead('Plan an activity') + '<label class="f">What<input id="eT" maxlength="80" placeholder="Sunday morning walk at Lodhi Garden"></label>' +
        '<div class="grid g2"><label class="f">When<input id="eW" type="datetime-local" min="' + mn + '"></label><label class="f">City<input id="eC" value="' + esc(me.city || '') + '" maxlength="60"></label></div>' +
        '<label class="f">Public meeting point<input id="eP" maxlength="120" placeholder="Main gate, Lodhi Garden"></label><label class="f">Details<textarea id="eD" rows="3" maxlength="600"></textarea></label>' +
        '<label class="f">Spots<input id="eN" type="number" min="2" max="200" value="10"></label>' + A.foot('eGo', 'Create'), {}, function () {
        $('eGo').onclick = async function () {
          if (!val('eT') || !val('eW') || !val('eC') || !val('eP')) return U.toast('Fill in what, when, city and meeting point', true);
          var row = { client_id: me.client_id, title: val('eT'), starts_at: new Date(val('eW')).toISOString(), city: val('eC'), place: val('eP'), details: val('eD'), capacity: num('eN') };
          var ne = await q(sb.from('community_events').insert(row).select().single()); if (!ne) return;
          await sb.from('event_rsvps').insert({ event_id: ne.id, client_id: me.client_id });
          U.close(); U.toast('Activity created'); events(me);
        };
      });
    };
  }

  async function settings(me) {
    var c = (await q(sb.from('consents').select('id').eq('client_id', A.cid()).eq('purpose', 'community').is('withdrawn_at', null)) || [])[0];
    $('cv').innerHTML = card('Your community profile', '<div class="grid g2"><label class="f">Display name<input id="sA" value="' + esc(me.alias) + '" maxlength="24" pattern="[A-Za-z0-9 ._\\-]{3,24}"></label><label class="f">City<input id="sC" value="' + esc(me.city || '') + '" maxlength="60"></label></div>' +
        '<label class="row nw sm" style="margin-top:10px"><input type="checkbox" id="sL"' + (me.show_on_leaderboard ? ' checked' : '') + '> Show me on the leaderboard</label><div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn pri" id="sGo">Save</button></div>') +
      card('Leave the community', '<div class="sm mut">Removes your display name, posts and activity sign-ups now.</div><button class="btn danger" id="sOut" style="margin-top:10px">Leave</button>');
    $('sGo').onclick = async function () {
      if (!$('sA').checkValidity()) return $('sA').reportValidity();
      var r = await sb.from('community_profiles').update({ alias: val('sA'), city: val('sC'), show_on_leaderboard: $('sL').checked }).eq('client_id', me.client_id);
      if (r.error) return U.toast(/duplicate|unique/i.test(r.error.message) ? 'That display name is taken' : r.error.message, true); U.toast('Saved');
    };
    $('sOut').onclick = async function () { if (c && await U.confirm('Leave the community?', 'Your posts and sign-ups are removed now.', 'Leave', true) && await q(sb.from('consents').update({ withdrawn_at: new Date().toISOString() }).eq('id', c.id))) { U.toast('You have left the community'); A.views.community(); } };
  }

  /* ---------- Shop ---------- */
  var CAT = [['', 'All', 'store'], ['scale_body', 'Body scales', 'scale'], ['scale_kitchen', 'Kitchen scales', 'scale'], ['restaurant_meal', 'Meals', 'utensils'], ['nutrition', 'Nutrition', 'leaf'], ['merchandise', 'Merch', 'award']];
  var CL = {}; CAT.forEach(function (c) { CL[c[0]] = c; });
  var SF = '';
  A.views.shop = async function () {
    var r = await Promise.all([q(sb.from('market_listings').select('*').eq('active', true).order('category').order('title')), sb.from('meal_logs').select('kcal_est').eq('client_id', A.cid()).gte('eaten_at', A.today() + 'T00:00:00+05:30')]);
    var list = r[0] || [], eaten = (r[1].data || []).reduce(function (s, l) { return s + (+l.kcal_est || 0); }, 0), tg = S.target || {}, left = tg.kcal ? tg.kcal - eaten : null;
    var L2 = list.filter(function (x) { return !SF || x.category === SF; });
    $('main').innerHTML = '<div class="chips scrollx">' + CAT.map(function (c) { return '<button data-c="' + c[0] + '" class="' + (SF === c[0] ? 'on' : '') + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (L2.length ? '<div class="shop">' + L2.map(function (x) {
        var c = CL[x.category], meal = x.category === 'restaurant_meal' || x.category === 'nutrition';
        return '<div class="card item"><div class="row nw"><span class="score tone-' + (meal ? 'gold' : 'pri') + '" style="width:44px;height:44px">' + I(c[2]) + '</span><div class="sp"><b>' + esc(x.title) + '</b><div class="xs dim">' + esc(x.seller_name) + (x.city ? ' · ' + esc(x.city) : '') + '</div></div>' + (x.is_sample ? '<span class="pill">Sample</span>' : '') + '</div>' +
          (x.description ? '<div class="sm mut" style="margin-top:8px">' + esc(x.description) + '</div>' : '') +
          (x.kcal != null ? '<div class="mstats" style="margin-top:10px"><div><b>' + U.n0(x.kcal) + '</b><span>kcal</span></div><div><b>' + U.n1(x.protein_g) + '</b><span>protein g</span></div><div><b>' + U.n1(x.carb_g) + '</b><span>carbs g</span></div><div><b>' + U.n1(x.fat_g) + '</b><span>fat g</span></div></div>' +
            '<div class="xs dim" style="margin-top:6px">' + esc(x.serving_desc || '') + (x.nutrition_basis ? ' · ' + { declared_by_seller: 'Declared by seller', lab_report: 'Lab tested', computed_from_ifct: 'Computed from IFCT' }[x.nutrition_basis] : '') + (x.fssai_licence ? ' · FSSAI ' + esc(x.fssai_licence) : '') + '</div>' +
            (left != null && x.category === 'restaurant_meal' ? '<div class="fit ' + (x.kcal <= left ? 'ok' : 'over') + '">' + I(x.kcal <= left ? 'check' : 'alert', 's') + (x.kcal <= left ? 'Fits today: ' + U.n0(left - x.kcal) + ' kcal left after' : U.n0(x.kcal - left) + ' kcal over today') + '</div>' : '') : '') +
          '<div class="row" style="margin-top:12px"><b style="font-size:18px">' + (x.price_inr != null ? '₹' + U.n0(x.price_inr) : '') + '</b><span class="sp"></span>' + (x.url ? '<a class="btn pri sm" href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer sponsored">View at seller' + I('chevr', 's') + '</a>' : '<button class="btn sm" disabled>Coming soon</button>') + '</div>' +
          (x.return_policy || x.seller_address ? '<details class="xs dim" style="margin-top:8px"><summary>Seller details</summary>' + esc(x.seller_address || '') + (x.seller_contact ? '<br>' + esc(x.seller_contact) : '') + (x.return_policy ? '<br>Returns: ' + esc(x.return_policy) : '') + '</details>' : '') + '</div>';
      }).join('') + '</div>' : '<div class="card empty">' + I('store', 'l') + 'Nothing here yet</div>') +
      '<p class="xs dim" style="text-align:center;padding:0 10px">Products are sold by third-party sellers on their own sites. Nutrition values are as stated by the seller.</p>';
    on('[data-c]', 'click', function (b) { SF = b.dataset.c; A.views.shop(); });
  };
})();
