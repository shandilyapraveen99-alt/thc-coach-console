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
SNAP['client_daily'] = [{'day': str(_today - _d.timedelta(days=59 - i)), 'kcal': 1300 + (i * 37) % 400, 'protein': 60, 'meals': 4 if i % 6 else 0, 'on_plan': 3 if i % 4 else 1, 'off_plan': 1 if i % 3 == 0 else 0, 'skipped': 0,
    'move_min': (i * 13) % 50, 'burn': 150, 'steps': 6000 + i * 200, 'water': 1.5 + (i % 5) * 0.4, 'sleep': 5.5 + (i % 5) * 0.7, 'energy': 1 + i % 5, 'mood': 2 + i % 4, 'hunger': 1 + (i * 3) % 5} for i in range(60)]
SNAP['my_client'][0]['start_date'] = str(_today - _d.timedelta(days=40))
SNAP['plan_sessions'] = [{'id': 'ps%d' % d, 'plan_id': SNAP['plans'][0]['id'], 'day_index': d, 'activity_code': None, 'title': 'Brisk walk + core', 'minutes': 40, 'intensity': 'moderate', 'details': '30 min brisk walk\n3 x 12 glute bridges', 'position': 0, 'activities': None} for d in (0, 2, 4, _today.weekday())]
SNAP['messages'] = [{'id': 'm1', 'client_id': cl['id'], 'sender': 'x', 'from_staff': True, 'body': 'Great consistency this week! Try adding 10 more minutes to Thursday\'s walk.', 'created_at': str(_today) + 'T04:00:00Z', 'read_at': None},
                    {'id': 'm2', 'client_id': cl['id'], 'sender': UID, 'from_staff': False, 'body': 'Thank you! Will do.', 'created_at': str(_today) + 'T05:00:00Z', 'read_at': None}]
SNAP['community_profiles'] = [{'client_id': cl['id'], 'alias': 'Bride2Be_A', 'city': 'Delhi', 'show_on_leaderboard': True, 'created_at': '2026-12-01T00:00:00Z'}]
SNAP['leaderboard'] = [{'alias': n, 'city': c, 'streak': s, 'on_plan_pct': o, 'active_min_7d': m, 'checkins_7d': k, 'points': pt, 'is_me': n == 'Bride2Be_A'} for n, c, s, o, m, k, pt in
    [('FitNisha', 'Delhi', 21, 92, 260, 7, 117), ('Bride2Be_A', 'Delhi', 12, 85, 180, 6, 100), ('Meher.R', 'Mumbai', 9, 78, 150, 5, 85), ('Sana_K', 'Pune', 4, 60, 90, 4, 57)]]
SNAP['community_posts'] = [{'id': 'cp1', 'client_id': 'z', 'kind': 'win', 'body': 'Fit into my engagement lehenga without alterations today!', 'city': 'Delhi', 'status': 'visible', 'created_at': str(_today) + 'T03:00:00Z', 'community_profiles': {'alias': 'FitNisha', 'city': 'Delhi'}}]
SNAP['foods'] = [{'id': 'IL003', 'name': 'Paneer', 'local_names': 'Paneer, cottage cheese', 'kcal': 305.4, 'protein_g': 18.86, 'source_id': 'IFCT_2017'}]
SNAP['post_cheers'] = [{'post_id': 'cp1', 'client_id': cl['id']}]
SNAP['community_events'] = [{'id': 'ev1', 'client_id': 'z', 'city': 'Delhi', 'title': 'Sunday walk at Lodhi Garden', 'details': 'Easy pace, 45 minutes.', 'place': 'Gate 1, Lodhi Garden', 'starts_at': str(_today + _d.timedelta(days=3)) + 'T01:30:00Z', 'capacity': 12, 'status': 'open', 'community_profiles': {'alias': 'FitNisha'}}]
SNAP['event_rsvps'] = [{'event_id': 'ev1', 'client_id': 'z'}]
SNAP['market_listings'] = [
  {'id': 'ml1', 'category': 'restaurant_meal', 'title': 'Paneer tikka bowl with brown rice', 'description': 'Grilled paneer, brown rice, salad.', 'seller_name': 'Sample kitchen', 'city': 'Delhi', 'price_inr': 329, 'url': None, 'kcal': 520, 'protein_g': 28, 'carb_g': 48, 'fat_g': 22, 'fibre_g': 7, 'serving_desc': '1 bowl, 380 g', 'nutrition_basis': 'declared_by_seller', 'fssai_licence': None, 'is_sample': True, 'active': True},
  {'id': 'ml2', 'category': 'scale_kitchen', 'title': 'Kitchen scale, 1 g steps', 'description': 'Up to 5 kg with tare.', 'seller_name': 'Sample seller', 'city': None, 'price_inr': 449, 'url': 'https://example.com', 'kcal': None, 'is_sample': True, 'active': True}]
SNAP['consent_notices'].append({'id': 'cn-comm', 'purpose': 'community', 'version': '1.0', 'body': 'Community participation (optional) ...', 'published_at': '2026-12-11T00:00:00Z'})

if os.environ.get('ONBOARD'):
    SNAP['my_client'] = []
    for r in SNAP['profiles']: r['role'] = 'client'
pages = ['#/today', '#/plan', '#/progress/overview', '#/progress/calendar', '#/progress/trackers', '#/progress/badges', '#/community/leaderboard', '#/community/wins', '#/community/activities', '#/shop', '#/messages', '#/me']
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
    if os.environ.get('ONBOARD'):
        pg.wait_for_selector('#obS', timeout=8000); out = os.path.join(os.path.dirname(__file__), 'shots')
        pg.screenshot(path=os.path.join(out, 'c_onb1.png'), full_page=True)
        pg.fill('#oName', 'Test Person'); pg.click('#obNext'); pg.wait_for_timeout(200)
        pg.fill('#oAge', '28'); pg.select_option('#oSex', 'female'); pg.fill('#oH', '162'); pg.fill('#oW', '68'); pg.click('#obNext'); pg.wait_for_timeout(200)
        pg.select_option('#oAct', 'sedentary'); pg.click('#obNext'); pg.select_option('#oDiet', 'veg'); pg.click('#obNext'); pg.click('#obNext'); pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(out, 'c_onb_safety.png'), full_page=True)
        for i, v in [('sAdult', 'true'), ('sPreg', 'no'), ('sCond', 'false'), ('sMed', 'false'), ('sInj', 'false'), ('sEd', 'no'), ('sSurg', 'false')]: pg.select_option('#' + i, v)
        pg.click('#obNext'); pg.click('#obNext'); pg.wait_for_timeout(200); pg.check('#cOk'); pg.click('#obNext'); pg.wait_for_timeout(800)
        print('onboarding submitted; title now:', pg.inner_text('#gTitle') if pg.is_visible('#gate') else 'app')
        b.close(); srv.shutdown(); print('\nERRORS:' if errors else '\nNO JS ERRORS', *errors, sep='\n'); sys.exit(1 if errors else 0)
    pg.wait_for_selector('#app:not(.hidden)', timeout=8000)
    out = os.path.join(os.path.dirname(__file__), 'shots'); os.makedirs(out, exist_ok=True)
    for h in pages:
        pg.evaluate('h => location.hash = h', h); pg.wait_for_timeout(800)
        pg.screenshot(path=os.path.join(out, 'c_' + h[2:].replace('/', '_') + '.png'), full_page=True)
        print('ok', h, '|', pg.inner_text('#main')[:80].replace('\n', ' '))
    pg.evaluate('h => location.hash = h', '#/today'); pg.wait_for_timeout(700)
    pg.click('[data-swap]'); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(out, 'c_swap.png')); pg.keyboard.press('Escape')
    pg.click('#qSnap'); pg.wait_for_timeout(400); pg.fill('#fQ', 'paneer'); pg.wait_for_timeout(600)
    if pg.query_selector('#fR [data-f]'): pg.click('#fR [data-f]'); pg.wait_for_timeout(200)
    print('meal total:', pg.inner_text('#fTot')); pg.screenshot(path=os.path.join(out, 'c_meal.png')); pg.keyboard.press('Escape')
    pg.click('[data-sess]'); pg.wait_for_timeout(400); pg.screenshot(path=os.path.join(out, 'c_workout.png')); pg.keyboard.press('Escape')
    pg.evaluate('h => location.hash = h', '#/progress/badges'); pg.wait_for_timeout(800)
    got = pg.query_selector('.bdg:not(.off)')
    if got: got.click(); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(out, 'c_badge.png'))
    b.close()
srv.shutdown()
print('\nERRORS:' if errors else '\nNO JS ERRORS', *errors, sep='\n')
sys.exit(1 if errors else 0)
