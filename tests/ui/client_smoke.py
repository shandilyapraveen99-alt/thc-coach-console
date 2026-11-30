"""UI smoke test: serves web/ locally, mocks Supabase with a snapshot of the real test database
(read as coach A under row-level security), visits every screen and fails on any JS error."""
import base64, json, re, sys, threading, http.server, socketserver, functools, urllib.parse, os, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'web'))
SNAP = json.load(open(os.path.join(os.path.dirname(__file__), 'snapshot.json')))
AS_ADMIN = False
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

def jwt(payload):
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    return b({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b(payload) + '.sig'

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', 8766), functools.partial(Q, directory=ROOT))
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


cl = SNAP['clients'][0]; cl['auth_user_id'] = UID
en = SNAP['enrolments'][0]
SNAP['my_client'] = [{'client_id': cl['id'], 'full_name': 'Ananya Sharma', 'email': 'demo.client@example.invalid', 'phone': None, 'program': 'Get Lehenga Ready', 'brand': 'The Health Company',
  'event_label': 'Wedding date', 'enrolment_status': 'active', 'start_date': str(_today - _d.timedelta(days=30)), 'event_date': en['event_date'], 'outfit_fitting_date': None, 'goal_weight_kg': 62,
  'coach_name': 'Yogesh', 'coach_credentials': 'FITTR certified coach', 'diet_pref': 'veg', 'sex': 'female'}]
mon = _today - _d.timedelta(days=_today.weekday())
for p in SNAP['plans']: p['week_start'] = str(mon); p['status'] = 'published'
rec = SNAP['recipes']
SNAP['plan_meals'] = [{'id': 'pm%d%d' % (d, k), 'plan_id': SNAP['plans'][0]['id'], 'day_index': d, 'slot': sl, 'recipe_id': rec[k]['id'], 'servings': 1,
  'alternative_recipe_ids': [rec[k + 3]['id']], 'note': None, 'recipes': {'id': rec[k]['id'], 'name': rec[k]['name'], 'per_serving': rec[k]['per_serving']}}
  for d in range(7) for k, sl in enumerate(['breakfast', 'lunch', 'evening_snack', 'dinner'])]
SNAP['plans'][0]['coach_note'] = 'Great week so far. Keep the water up.'
for l in SNAP['meal_logs']: l['recorded_by'] = UID; l['plan_meal_id'] = 'pm%d0' % _today.weekday()
SNAP['consent_notices'][0]['body'] = SNAP['consent_notices'][0]['body'][:400]

pages = ['#/today', '#/plan', '#/move', '#/progress', '#/me']
errors = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errors.append('pageerror: %s' % e))
    pg.on('console', lambda m: errors.append('console.%s: %s' % (m.type, m.text)) if m.type == 'error' else None)
    pg.route('https://oisndkagygaojtttilfb.supabase.co/**', handle)
    pg.goto('http://127.0.0.1:8766/app/index.html')
    pg.screenshot(path=os.path.join(os.path.dirname(__file__), 'shots', 'c_login.png'))
    pg.fill('#lE', 'client@example.invalid'); pg.fill('#lP', 'test-password-123'); pg.click('#lf button')
    pg.wait_for_selector('#app:not(.hidden)', timeout=8000)
    out = os.path.join(os.path.dirname(__file__), 'shots'); os.makedirs(out, exist_ok=True)
    for h in pages:
        pg.evaluate('h => location.hash = h', h); pg.wait_for_timeout(800)
        pg.screenshot(path=os.path.join(out, 'c_' + h[2:] + '.png'), full_page=True)
        print('ok', h, '|', pg.inner_text('#main')[:80].replace('\n', ' '))
    pg.evaluate('h => location.hash = h', '#/today'); pg.wait_for_timeout(700)
    pg.click('[data-swap]'); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(out, 'c_swap.png')); pg.keyboard.press('Escape')
    pg.click('[data-w="0.25"]'); print('water:', pg.inner_text('#wv'))
    pg.evaluate('h => location.hash = h', '#/progress'); pg.wait_for_timeout(700)
    got = pg.query_selector('.bdg:not(.off)')
    if got: got.click(); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(out, 'c_badge.png'))
    b.close()
srv.shutdown()
print('\nERRORS:' if errors else '\nNO JS ERRORS', *errors, sep='\n')
sys.exit(1 if errors else 0)
