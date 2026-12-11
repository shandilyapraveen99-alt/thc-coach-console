"""UI smoke test: serves web/ locally, mocks Supabase with a snapshot of the real test database
(read as coach A under row-level security), visits every screen and fails on any JS error."""
import base64, json, re, sys, threading, http.server, socketserver, functools, urllib.parse, os, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'web'))
SNAP = json.load(open(os.path.join(os.path.dirname(__file__), 'snapshot.json')))
AS_ADMIN = '--admin' in sys.argv
UID = '00000000-0000-4000-a000-000000000001' if AS_ADMIN else '00000000-0000-4000-a000-000000000002'
if AS_ADMIN:
    SNAP['audit_log'] = [{'id': 1, 'at': '2026-11-29T20:00:00Z', 'actor': UID, 'table_name': 'targets', 'action': 'insert', 'changed_columns': ['kcal']}]
    SNAP['data_requests'] = []
SNAP['recipe_qa'] = ['Cumin seeds: Stored energy 304.5 kcal vs 356.6 kcal from macronutrients — verify against source']
import datetime as _d
_today = _d.date.today()
SNAP['coach_roster'] = [dict(r, phone='9876543210', whatsapp='9876543210', goal_weight=62, last_log_on=str(_today), adherence_7d=78, streak=5,
    kcal_target=1450, kcal_avg_7d=1510, plan_status=r.get('plan_status_this_week')) for r in SNAP['dashboard']]
SNAP['client_daily'] = [{'day': str(_today - _d.timedelta(days=13 - i)), 'kcal': 1300 + (i * 37) % 400, 'protein': 60, 'meals': 4, 'on_plan': 3, 'off_plan': 1, 'skipped': 0,
    'move_min': (i * 13) % 50, 'burn': 150, 'steps': 6000 + i * 200, 'water': 2.2, 'sleep': 7, 'energy': 3 + i % 3, 'mood': 4, 'hunger': 3} for i in range(14)]
SNAP['plan_templates'] = [{'id': 't1', 'name': 'Veg 1450', 'description': 'Standard week', 'kcal_per_day': 1450, 'created_by': UID, 'created_at': '2026-11-20T00:00:00Z',
    'meals': [{'day_index': 0, 'slot': 'breakfast', 'recipe_id': SNAP['recipes'][0]['id'], 'servings': 1}]}]
SNAP['enrolments'][0]['goal_weight_kg'] = 62
_mon = _today - _d.timedelta(days=_today.weekday())
for _p in SNAP['plans']: _p['week_start'] = str(_mon); _p['status'] = 'draft'
for _i, _r in enumerate(SNAP['recipes']): _r['cuisine'] = ['North Indian', 'South Indian', 'Bengali'][_i % 3]
SNAP['plan_sessions'] = [{'id': 'ps1', 'plan_id': SNAP['plans'][0]['id'], 'day_index': 1, 'activity_code': None, 'title': 'Brisk walk', 'minutes': 40, 'intensity': 'moderate', 'details': None, 'position': 0}]
SNAP['messages'] = [{'id': 'm1', 'client_id': SNAP['clients'][0]['id'], 'from_staff': False, 'body': 'Is it ok to swap lunch?', 'created_at': '2026-12-11T05:00:00Z', 'read_at': None}]
SNAP['market_listings'] = [{'id': 'ml1', 'category': 'restaurant_meal', 'title': 'Paneer bowl', 'seller_name': 'Sample kitchen', 'price_inr': 329, 'kcal': 520, 'protein_g': 28, 'is_sample': True, 'active': True}]
SNAP['community_reports'] = []; SNAP['community_posts'] = []; SNAP['community_events'] = []

def jwt(payload):
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    return b({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b(payload) + '.sig'

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', 8765), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def handle(route):
    req = route.request; u = urllib.parse.urlparse(req.url); path = u.path
    exp = int(time.time()) + 3600
    if path.startswith('/auth/v1/token'):
        tok = jwt({'sub': UID, 'role': 'authenticated', 'exp': exp, 'aud': 'authenticated'})
        user = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'coach@example.invalid', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-11-29T00:00:00Z'}
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'access_token': tok, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'refresh_token': 'r', 'user': user}))
    if path.startswith('/auth/v1/'):
        return route.fulfill(status=200, content_type='application/json', body='{}')
    m = re.match(r'/rest/v1/(rpc/)?([a-z_]+)', path)
    name = m.group(2)
    if m.group(1):
        data = SNAP.get('dashboard' if name == 'coach_dashboard' else name, None)
        return route.fulfill(status=200, content_type='application/json', body=json.dumps(data if data is not None else True))
    rows = list(SNAP.get(name) or [])
    if name == 'profiles' and not AS_ADMIN:
        pass
    if AS_ADMIN and name == 'profiles':
        for r in rows: r = r
    if req.method in ('POST', 'PATCH', 'DELETE'):
        body = req.post_data_json if req.post_data else {}
        obj = body[0] if isinstance(body, list) and body else body
        if isinstance(obj, dict): obj.setdefault('id', '11111111-1111-4111-8111-111111111111')
        if 'vnd.pgrst.object' in (req.headers.get('accept') or ''):
            return route.fulfill(status=201, content_type='application/json', body=json.dumps(obj))
        return route.fulfill(status=201, content_type='application/json', body='[]')
    qs = urllib.parse.parse_qs(u.query)
    for k, v in qs.items():
        if k in ('select', 'order', 'limit', 'or', 'offset'): continue
        val = v[0]
        if val.startswith('eq.'):
            want = val[3:]
            rows = [r for r in rows if str(r.get(k)).lower() == want.lower()]
    if req.method == 'HEAD':
        return route.fulfill(status=200, headers={'content-range': '0-0/%d' % len(rows)}, body='')
    if 'vnd.pgrst.object' in (req.headers.get('accept') or ''):
        if not rows:
            return route.fulfill(status=406, content_type='application/json', body=json.dumps({'code': 'PGRST116', 'message': 'no rows', 'details': 'The result contains 0 rows', 'hint': None}))
        return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows[0]))
    return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))

# make the logged-in profile match the role under test
for p in SNAP['profiles']:
    if p['id'] == UID: p['role'] = 'admin' if AS_ADMIN else 'coach'
if AS_ADMIN and not any(p['id'] == UID for p in SNAP['profiles']):
    SNAP['profiles'].append({'id': UID, 'role': 'admin', 'full_name': 'Test Admin', 'email': 'a@example.invalid', 'active': True})

cid = SNAP['clients'][0]['id']; rid = [r for r in SNAP['recipes'] if r['name'] == 'Dal tadka'][0]['id']
pages = ['#/today', '#/clients'] + ['#/clients/%s/%s' % (cid, t) for t in ['overview', 'messages', 'nutrition', 'activity', 'checkins', 'progress', 'notes', 'profile']] + \
        ['#/recipes', '#/recipes/' + rid, '#/templates', '#/activities', '#/sources', '#/new-client']
if AS_ADMIN: pages += ['#/admin/market', '#/admin/moderation', '#/admin/team', '#/admin/foods', '#/admin/requests', '#/admin/retention', '#/admin/audit']

errors = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1360, 'height': 900})
    pg.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
    pg.on('console', lambda m: errors.append('console.%s: %s' % (m.type, m.text)) if m.type == 'error' else None)
    pg.route('https://oisndkagygaojtttilfb.supabase.co/**', handle)
    pg.goto('http://127.0.0.1:8765/index.html')
    pg.fill('#lEmail', 'coach@example.invalid'); pg.fill('#lPass', 'test-password-123'); pg.click('#loginForm button')
    pg.wait_for_selector('#shell:not(.hidden)', timeout=8000)
    out = os.path.join(os.path.dirname(__file__), 'shots'); os.makedirs(out, exist_ok=True)
    for h in pages:
        pg.evaluate('h => location.hash = h', h); pg.wait_for_timeout(700)
        txt = pg.inner_text('#main')
        if 'Loading…' in txt and len(txt) < 20: errors.append('stuck loading: ' + h)
        name = re.sub(r'[^a-z]+', '_', h.split('/')[-1] if len(h.split('/')) > 3 else h)[:30]
        pg.screenshot(path=os.path.join(out, ('admin_' if AS_ADMIN else '') + name.strip('_') + '.png'), full_page=True)
        print('ok', h, '|', txt[:70].replace('\n', ' '))
    # interactive bits
    pg.evaluate('h => location.hash = h', '#/clients/%s/nutrition' % cid); pg.wait_for_timeout(800)
    pg.screenshot(path=os.path.join(out, 'nutrition_full.png'), full_page=True)
    pg.screenshot(path=os.path.join(out, 'plan_builder.png'), full_page=True)
    if pg.query_selector('#pFill'):
        pg.click('#pFill'); pg.wait_for_timeout(400); pg.screenshot(path=os.path.join(out, 'fill_week.png')); pg.keyboard.press('Escape')
    if pg.query_selector('[data-meal]'):
        pg.click('[data-meal]'); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(out, 'meal_equiv.png')); pg.keyboard.press('Escape')
    if pg.query_selector('[data-add]'):
        pg.click('[data-add]'); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(out, 'picker.png')); pg.keyboard.press('Escape')
    pg.click('#tSet'); pg.wait_for_timeout(300); pg.click('[data-d="750"]'); print('targets 750 ->', pg.input_value('#tfK'), 'kcal,', pg.input_value('#tfP'), 'g')
    pg.fill('#tfK', '1100'); pg.dispatch_event('#tfK', 'input'); print('check:', pg.inner_text('#tfChk')[:120].replace('\n', ' | '))
    pg.screenshot(path=os.path.join(out, 'targets_drawer.png')); pg.keyboard.press('Escape')
    pg.evaluate('h => location.hash = h', '#/clients/%s/activity' % cid); pg.wait_for_timeout(700)
    pg.click('#aLog'); pg.wait_for_timeout(300); pg.fill('#mvM', '30'); pg.wait_for_timeout(200)
    print('movement:', pg.inner_text('#mvEst'), pg.inner_text('#mvEstK')); pg.screenshot(path=os.path.join(out, 'movement_drawer.png'))
    pg.keyboard.press('Escape')
    pg.evaluate('h => location.hash = h', '#/new-client'); pg.wait_for_timeout(400)
    pg.fill('#ncEv', 'FORM-001'); pg.check('#ncOk'); pg.click('#ncNext'); pg.wait_for_timeout(200)
    print('wizard step 2 visible:', pg.is_visible('#ncName')); pg.screenshot(path=os.path.join(out, 'wizard.png'))
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.evaluate('h => location.hash = h', '#/today'); pg.wait_for_timeout(700)
    pg.screenshot(path=os.path.join(out, 'mobile_today.png'), full_page=True)
    b.close()
srv.shutdown()
print('\nERRORS:' if errors else '\nNO JS ERRORS', *errors, sep='\n')
sys.exit(1 if errors else 0)
