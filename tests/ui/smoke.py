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
pages = ['#/today', '#/clients'] + ['#/clients/%s/%s' % (cid, t) for t in ['overview', 'safety', 'intake', 'targets', 'plans', 'logs', 'measure', 'reviews']] + \
        ['#/recipes', '#/recipes/' + rid, '#/activities', '#/sources', '#/new-client']
if AS_ADMIN: pages += ['#/admin/users', '#/admin/foods', '#/admin/requests', '#/admin/audit']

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
    # interactive bits: targets calculator, movement modal, recipe picker
    pg.evaluate('h => location.hash = h', '#/clients/%s/targets' % cid); pg.wait_for_timeout(600)
    pg.select_option('#tfDef', '750'); print('targets 750 ->', pg.input_value('#tfK'), 'kcal,', pg.input_value('#tfP'), 'g')
    pg.fill('#tfK', '1100'); print('check:', pg.inner_text('#tfChk')[:120].replace('\n', ' | '))
    pg.evaluate('h => location.hash = h', '#/clients/%s/logs' % cid); pg.wait_for_timeout(600)
    pg.click('#addMove'); pg.wait_for_timeout(300); pg.select_option('#mvC', 'walk'); pg.fill('#mvM', '30'); pg.wait_for_timeout(200)
    print('movement:', pg.inner_text('#mvEst')[:140]); pg.screenshot(path=os.path.join(out, 'movement_modal.png'))
    pg.keyboard.press('Escape')
    b.close()
srv.shutdown()
print('\nERRORS:' if errors else '\nNO JS ERRORS', *errors, sep='\n')
sys.exit(1 if errors else 0)
