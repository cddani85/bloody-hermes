#!/usr/bin/env python3
"""The chat gateway against fake servers: one process, ten platforms, webhooks, a scheduled job and a
kanban worker. Usage: python3 tests/gateway/check.py [PROGRAM]. Needs node and openssl; nothing leaves
this machine. CHECK_PORT sets the first of the 20 ports it uses (19300), CHECK_ONLY names one part."""
import atexit, base64, hashlib, hmac, json, os, re, shutil, signal, subprocess, sys, tempfile, time, traceback, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else HERE + '/../../bhermes')
PORT = int(os.environ.get('CHECK_PORT', 19300)); ONLY = os.environ.get('CHECK_ONLY', '')
M, T, D = (f'http://127.0.0.1:{PORT + i}' for i in range(3))
at = lambda n: PORT + 3 + n
TMP = tempfile.mkdtemp(prefix='bhermes-gateway-'); H = TMP + '/home'; W = TMP + '/work'
env = {k: v for k, v in os.environ.items() if not re.search('proxy|_KEY$|_TOKEN$|^B?HERMES_', k, re.I)}
env.update(BHERMES_HOME=H, HOME=TMP)
procs, good, bad = [], 0, []

def finish():
    for p in procs: p.terminate()
    if os.environ.get('CHECK_KEEP'): print(TMP)
    else: shutil.rmtree(TMP, ignore_errors=True)
atexit.register(finish)

def http(url, data=None, headers={}, method=None):
    d = data if data is None or isinstance(data, bytes) else json.dumps(data).encode()
    r = urllib.request.Request(url, d, {'content-type': 'application/json', **headers}, method=method)
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r, timeout=20) as x: return x.status, x.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
js = lambda url, data=None: json.loads(http(url, data)[1] or 'null')

class Slow(Exception): pass
def until(f, what, t=10):
    end = time.time() + t
    while time.time() < end:
        v = f()
        if v: return v
        time.sleep(.03)
    raise Slow('nothing came: ' + what)
def check(ok, what, info=''):
    global good
    if ok: good += 1
    else: bad.append(what); print('FAIL', what, str(info)[:1500])
def put(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb' if isinstance(text, bytes) else 'w') as f: f.write(text)
def node(f, port, **k): procs.append(subprocess.Popen(['node', f'{HERE}/{f}'], env={**env, 'PORT': str(port), **k}))
def gateway():
    g = subprocess.Popen([B, 'gateway', 'run'], env=env, stderr=open(TMP + '/gw.log', 'a'), stdout=subprocess.DEVNULL, cwd=W); procs.append(g); return g
def run(*a):
    r = subprocess.run([B, *a], env=env, capture_output=True, text=True, timeout=60, cwd=W); return r.stdout + r.stderr
def log():
    with open(TMP + '/gw.log') as f: return f.read()
def idle():
    time.sleep(.25)
    until(lambda: log().count('a turn starts') <= sum(log().count(w) for w in ('the turn is done', 'the turn failed\n', 'the turn was stopped', ': done\n', 'not done\n')), 'the end of the turn', 20)

# ---- keys: one RSA key signs for Google and Microsoft, and is the service account's -----------
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()
def openssl(*a, data=None): return subprocess.run(['openssl', *a], input=data, capture_output=True, check=True).stdout
os.makedirs(W); os.makedirs(H + '/scripts')
openssl('genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', TMP + '/k.pem')
n = openssl('rsa', '-in', TMP + '/k.pem', '-noout', '-modulus').decode().split('=')[1].strip()
CERTS = json.dumps({'keys': [{'kty': 'RSA', 'kid': 'k1', 'n': b64(bytes.fromhex(n)), 'e': 'AQAB'}]})
def sign(claims, kid='k1'):
    s = b64(json.dumps({'alg': 'RS256', 'typ': 'JWT', 'kid': kid}).encode()) + '.' + b64(json.dumps(claims).encode())
    return s + '.' + b64(openssl('dgst', '-sha256', '-sign', TMP + '/k.pem', data=s.encode()))
put(TMP + '/sa.json', json.dumps({'client_email': 'bot@p', 'private_key': open(TMP + '/k.pem').read(), 'private_key_id': 'sa1', 'token_uri': D + '/goog/token'}))

# ---- settings ---------------------------------------------------------------------------------
put(H + '/config.yaml', f'''model: {{default: mock, base_url: {M}/v1}}
providers:
  other: {{base_url: {M}/other/v1, api_key: other-key}}
streaming: {{enabled: true}}
telegram: {{base_url: {T}, unauthorized_dm_behavior: pair}}
signal: {{http_url: {D}/signal}}
mattermost: {{url: {D}/mm}}
matrix: {{homeserver: {D}/mx}}
ntfy: {{server: {D}/ntfy}}
line: {{base_url: {D}/line, port: {at(0)}, host: 127.0.0.1, public_url: https://line.example}}
google_chat: {{base_url: {D}/gchat, pubsub_url: {D}/pubsub, keys_url: {D}/goog/certs}}
teams: {{token_url: {D}/teams/token, keys_url: {D}/goog/certs, port: {at(1)}, host: 127.0.0.1}}
whatsapp_cloud: {{base_url: {D}/graph, webhook_port: {at(2)}, webhook_host: 127.0.0.1}}
platforms:
  webhook:
    enabled: true
    extra:
      host: 127.0.0.1
      port: {at(3)}
      routes:
        build: {{prompt: "saw {{n}}", secret: hooksecret, deliver: matrix}}
        noted: {{prompt: "news {{n}}", secret: hooksecret, deliver: matrix, deliver_only: true, mirror_to_session: true, deliver_extra: {{chat_id: "!dm:hs"}}}}
''')
put(H + '/.env', '''OPENAI_API_KEY=main-key
TELEGRAM_BOT_TOKEN=1:tok
TELEGRAM_ALLOWED_USERS=7
SIGNAL_ACCOUNT=+1000
SIGNAL_ALLOWED_USERS=+7,+1000
MATTERMOST_TOKEN=mtok
MATTERMOST_ALLOWED_USERS=u7
MATRIX_USER_ID=@bot:hs
MATRIX_PASSWORD=pw
MATRIX_ALLOWED_USERS=@ann:hs
MATRIX_HOME_ROOM=!home:hs
NTFY_TOPIC=top1
NTFY_ALLOWED_USERS=top1
LINE_CHANNEL_ACCESS_TOKEN=ltok
LINE_CHANNEL_SECRET=lsec
LINE_ALLOWED_USERS=U7
GOOGLE_CHAT_SERVICE_ACCOUNT_JSON=%s/sa.json
GOOGLE_CHAT_PROJECT_ID=pr
GOOGLE_CHAT_SUBSCRIPTION_NAME=sub
GOOGLE_CHAT_ALLOWED_USERS=ann@x.y
TEAMS_CLIENT_ID=app1
TEAMS_CLIENT_SECRET=tsec
TEAMS_TENANT_ID=ten
TEAMS_ALLOWED_USERS=aad1
WHATSAPP_CLOUD_PHONE_NUMBER_ID=PN1
WHATSAPP_CLOUD_ACCESS_TOKEN=wtok
WHATSAPP_CLOUD_APP_SECRET=wsec
WHATSAPP_CLOUD_VERIFY_TOKEN=vt
WHATSAPP_CLOUD_ALLOWED_USERS=491
''' % TMP)
put(W + '/a.png', b'\x89PNG\r\n\x1a\n' + b'0' * 50); put(W + '/b.txt', 'plain text')
put(H + '/scripts/env.sh', 'env | cut -d= -f1\necho "token sk-' + 'abcdefghijklmnopqrstuvwxyz0123456789ABCD"\n')

# ---- what each platform sends and gets --------------------------------------------------------
num = [5000]
def fresh(): num[0] += 1; return num[0]
sent = lambda: js(D + '/ctl/log')
def clear(): js(D + '/ctl/clear'); js(T + '/ctl/clear')

tglog = lambda: js(T + '/ctl/log')
def tg(text, who=7, **k): js(T + '/ctl/up', {'message': {'message_id': fresh(), 'date': int(time.time()), 'chat': {'id': who, 'type': 'private'}, 'from': {'id': who, 'first_name': 'Ann', 'is_bot': False}, 'text': text, **k}})
tgtext = lambda: [x['a'].get('text', '') for x in tglog() if x['k'] in ('sendMessage', 'editMessageText')]
def tgsee(w, t=10): return until(lambda: [x for x in tgtext() if w in x], f'{w!r} on Telegram; there is {tgtext()[-3:]}', t)[-1]

def sg(text, who='+7', **k):
    i = fresh(); js(D + '/ctl/sse', {'envelope': {'sourceNumber': who, 'timestamp': i, 'dataMessage': {'timestamp': i, 'message': text, **k}}})
def sgself(text):
    i = fresh(); js(D + '/ctl/sse', {'envelope': {'sourceNumber': '+1000', 'timestamp': i, 'syncMessage': {'sentMessage': {'destinationNumber': '+1000', 'timestamp': i, 'message': text}}}})
def mm(text, who='u7', **k): js(D + '/ctl/mm', {'event': 'posted', 'data': {'channel_type': 'D', 'sender_name': '@ann', 'post': json.dumps({'id': str(fresh()).rjust(26, 'q'), 'user_id': who, 'channel_id': 'cD', 'message': text, 'type': '', **k})}})
def mx(text, who='@ann:hs', room='!dm:hs', **k): js(D + '/ctl/mx', {'room': room, 'type': 'm.room.message', 'event_id': f'${fresh()}', 'sender': who, 'origin_server_ts': int(time.time() * 1000), 'content': {'msgtype': 'm.text', 'body': text, **k}})
def ln(text, who='U7', key='lsec'):
    b = json.dumps({'events': [{'type': 'message', 'replyToken': f'rt{fresh()}', 'source': {'type': 'user', 'userId': who}, 'message': {'id': f'l{fresh()}', 'type': 'text', 'text': text}}]}).encode()
    return http(f'http://127.0.0.1:{at(0)}/line/webhook', b, {'X-Line-Signature': base64.b64encode(hmac.new(key.encode(), b, hashlib.sha256).digest()).decode()})[0]
def gc(text, who='ann@x.y', **k): js(D + '/ctl/pub', {'type': 'MESSAGE', 'space': {'name': 'spaces/A', 'type': 'DM'}, 'message': {'name': f'spaces/A/messages/m{fresh()}', 'sender': {'name': 'users/1', 'email': who, 'type': 'HUMAN'}, 'text': text, **k}})
def tm(text, who='aad1', claims={}, **k):
    url = D + '/teams/'; token = sign({'iss': 'https://api.botframework.com', 'aud': 'app1', 'exp': int(time.time()) + 600, 'serviceurl': url, **claims})
    return http(f'http://127.0.0.1:{at(1)}/api/messages', {'type': 'message', 'id': f't{fresh()}', 'serviceUrl': url, 'from': {'id': 'u', 'aadObjectId': who}, 'recipient': {'id': 'bot'}, 'conversation': {'id': 'C:1', 'conversationType': 'personal', 'tenantId': 'ten'}, 'text': text, **k}, {'authorization': 'Bearer ' + token})[0]
def wa(text, who='491', key='wsec'):
    b = json.dumps({'object': 'whatsapp_business_account', 'entry': [{'changes': [{'field': 'messages', 'value': {'metadata': {'phone_number_id': 'PN1'}, 'contacts': [{'wa_id': who, 'profile': {'name': 'Ann'}}], 'messages': [{'from': who, 'id': f'w{fresh()}', 'type': 'text', 'text': {'body': text}}]}}]}]}).encode()
    return http(f'http://127.0.0.1:{at(2)}/whatsapp/webhook', b, {'X-Hub-Signature-256': 'sha256=' + hmac.new(key.encode(), b, hashlib.sha256).hexdigest()})[0]

WHERE = {'signal': lambda x: x.get('k') == 'send', 'mattermost': lambda x: '/mm/api/v4/posts' in x.get('p', '') and x['m'] in ('POST', 'PUT'), 'matrix': lambda x: '/send/m.room.message/' in x.get('p', ''),
         'line': lambda x: '/line/v2/bot/message/' in x.get('p', '') and x['m'] == 'POST', 'google_chat': lambda x: x.get('p', '').startswith('/gchat') and x['m'] in ('POST', 'PATCH'), 'teams': lambda x: x.get('p', '').startswith('/teams/v3'),
         'whatsapp_cloud': lambda x: x.get('p', '').endswith('/PN1/messages'), 'ntfy': lambda x: x.get('p', '').startswith('/ntfy')}
out = lambda p: [x for x in sent() if WHERE[p](x)]
def see(p, w, t=10): return until(lambda: [x for x in out(p) if w in json.dumps(x['a'], ensure_ascii=False)], f'{w!r} on {p}; there is {json.dumps(out(p)[-2:])[-600:]}', t)[-1]
def quiet(p, w, secs=.8): time.sleep(secs); return not [x for x in out(p) if w in json.dumps(x['a'])]

# ---- the parts --------------------------------------------------------------------------------
def telegram():
    tg('hello'); tgsee('echo 1: hello'); idle()
    clear(); tg('slow'); tgsee('word29', 20); check(len([x for x in tglog() if x['k'] == 'editMessageText']) >= 2, 'an answer grows by edits'); idle()
    clear(); tg('run rm -rf /nonexistent/x'); q = until(lambda: [x for x in tglog() if 'reply_markup' in x['a']], 'buttons')[0]['a']['reply_markup']
    q = json.loads(q) if isinstance(q, str) else q; data = q['inline_keyboard'][0][0]['callback_data']
    press = lambda who: js(T + '/ctl/up', {'callback_query': {'id': f'cb{fresh()}', 'from': {'id': who}, 'message': {'message_id': 1, 'chat': {'id': 7, 'type': 'private'}}, 'data': data}})
    press(666); time.sleep(.6); check(not any('result:' in x for x in tgtext()), 'a stranger cannot press'); press(7); check('BLOCKED' not in tgsee('result:'), 'a button approves'); idle()
    clear(); tg(f'file {H}/.env'); idle(); tg(f'file {W}/a.png'); until(lambda: [x for x in tglog() if x['k'] == 'sendPhoto'], 'a picture'); check(not any(x['k'] == 'sendDocument' for x in tglog()), '.env is never sent'); idle()
    http(T + '/ctl/file?id=doc1', b'the content'); clear(); d = {'file_id': 'doc1', 'file_name': 'n.txt', 'mime_type': 'text/plain', 'file_size': 11}
    tg('', who=9, document=d); tgsee('pairing'); check(not any(x['k'] == 'getFile' for x in tglog()), 'nothing of a stranger is downloaded', tglog())
    tg('', caption='read it', document=d); check('the content' in tgsee('echo'), 'a file arrives'); idle()
    clear(); tg('slow'); tgsee('word3'); tg('/stop'); tgsee('Stopped'); idle(); check(not any('word29' in x for x in tgtext()), '/stop')
    clear(); tg('/platforms'); check('signal' in tgsee('Connected'), '/platforms')
    clear(); tg('/topic'); tgsee('topics are enabled'); tg('hello lobby'); tgsee('reserved for system commands'); tg('hello topic', message_thread_id=77, is_topic_message=True); tgsee('echo 1: hello topic')
    tg('/topic off'); tgsee('now OFF'); idle(); check(not any('hello lobby' in x for x in tgtext()), '/topic: no turn in the lobby')

def typed_answers():
    for p, say in (('signal', sg), ('mattermost', mm), ('matrix', mx), ('line', ln)):
        clear(); say('run rm -rf /nonexistent/y'); see(p, '/approve'); say('Yes'); check('BLOCKED' not in json.dumps(see(p, 'result:')), f'{p}: a typed yes approves'); idle()
        clear(); say('run rm -rf /nonexistent/z'); see(p, '/approve'); say('no'); check('BLOCKED' in json.dumps(see(p, 'result:')), f'{p}: a typed no denies'); idle()
        clear(); say('yes'); see(p, ': yes'); idle()
    clear(); mx('run rm -rf /nonexistent/q'); see('matrix', '/approve'); mx('!approve'); check('BLOCKED' not in json.dumps(see('matrix', 'result:')), 'matrix: !approve'); idle()

def signal_():
    clear(); sg('x', who='+8'); check(quiet('signal', 'echo'), 'signal: strangers'); sgself('note'); see('signal', 'echo 1: note'); time.sleep(1.2)
    check(len([x for x in out('signal') if 'echo' in x['a'].get('message', '')]) == 1, 'signal: the bot does not answer itself', [x['a'].get('message') for x in out('signal')]); idle()

def ntfy():
    b = json.dumps({'event': 'message', 'id': 'a1', 'topic': 'top1', 'message': 'grüße'}, ensure_ascii=False).encode(); b = b'{"event":"keepalive"}\n' + b; cut = b.index('ü'.encode()) + 1  # a line, then half a letter
    http(f'{D}/ctl/nt?cut={cut}', b); see('ntfy', 'echo 1: grüße'); idle()

def files():
    clear(); sg(f'file {W}/b.txt'); until(lambda: [x for x in out('signal') if x['a'].get('attachments')], 'a file on Signal'); idle()
    mm(f'file {W}/b.txt'); until(lambda: [x for x in out('mattermost') if x['a'].get('file_ids')], 'a file on Mattermost'); idle(); mx(f'file {W}/b.txt'); see('matrix', 'm.file'); idle()
    check(tm('x', claims={'aud': 'zz'}) == 200 and quiet('teams', 'echo'), 'teams: a token for someone else'); tm(f'file {W}/b.txt'); check('data:text/plain;base64,cGxhaW4gdGV4dA==' in json.dumps(see('teams', 'attachments')['a']), 'teams: a text file'); idle()
    check(ln('x', key='no') == 401, 'line: forged'); ln(f'file {W}/a.png'); m = [m for m in see('line', 'originalContentUrl')['a']['messages'] if m['type'] == 'image'][0]; path = m['originalContentUrl'].removeprefix('https://line.example'); idle()
    got = http(f'http://127.0.0.1:{at(0)}{path}'); check(got == (200, open(W + '/a.png', 'rb').read()), 'line: the picture can be fetched', got)
    check(http(f'http://127.0.0.1:{at(0)}/line/media/{"0" * 32}/a.png')[0] == 404 and http(f'http://127.0.0.1:{at(0)}{path}x')[0] == 404, 'line: nothing else can')
    clear(); gc(f'file {W}/b.txt'); see('google_chat', '/setup-files'); idle(); check(not [x for x in out('google_chat') if 'upload' in x['p']], 'google chat: no upload without consent')
    put(H + '/google_chat_user_client_secret.json', json.dumps({'installed': {'client_id': 'cid', 'client_secret': 'csec', 'token_uri': D + '/goog/token'}}))
    clear(); gc('/setup-files start'); state = re.search(r'[?&]state=([\w-]+)', json.dumps(see('google_chat', 'code_challenge')['a']))[1]
    gc('/setup-files http://localhost:1/?state=wrong&code=c1'); see('google_chat', 'exchange failed'); gc(f'/setup-files http://localhost:1/?state={state}&code=c1'); see('google_chat', 'Authorized!')
    check(oct(os.stat(H + '/google_chat_user_tokens/ann@x.y.json').st_mode)[-3:] == '600', 'google chat: the token file is private')
    clear(); gc(f'file {W}/b.txt'); s = see('google_chat', 'attachmentDataRef'); check(s['auth'] == 'Bearer utok' and [x for x in out('google_chat') if 'upload' in x['p']], 'google chat: a file goes out as the person', s); idle()
    check(wa('x', key='no') == 401, 'whatsapp: forged'); wa('hello'); see('whatsapp_cloud', 'echo 1: hello'); idle()

def jobs():
    clear(); m = js(M + '/log'); had = len(m)
    run('cron', 'create', '0 0 1 1 *', 'say hi', '--name', 'j1', '--deliver', 'matrix', '--provider', 'other', '--model', 'special', '--reasoning-effort', 'high')
    run('cron', 'run', 'j1'); s = see('matrix', 'echo 1', 30); check('home' in s['p'], 'a job answers in the home room', s['p'])
    r = [x for x in js(M + '/log')[had:] if x.get('model') == 'special']; check(r and r[0]['_auth'] == 'Bearer other-key' and r[0]['_path'].startswith('/other/') and r[0].get('reasoning_effort') == 'high', 'a job uses its own provider, model and effort', [(x.get('model'), x['_path'], x.get('reasoning_effort')) for x in js(M + '/log')[had:]])
    clear(); run('cron', 'create', '0 0 1 1 *', '--script', 'env.sh', '--no-agent', '--name', 'j2', '--deliver', 'matrix'); run('cron', 'run', 'j2'); t = json.dumps(see('matrix', 'PATH', 30)['a'])
    check(not re.search('TELEGRAM_BOT|GOOGLE_CHAT|WHATSAPP_CLOUD|OPENAI_API', t), 'a script sees no secrets', re.findall(r'[A-Z_]*(?:TOKEN|SECRET|JSON|KEY)', t)); check('abcdefghijklmnop' not in t, 'keys in the output of a script are hidden', t[-200:])
    check('not allowed' in run('cron', 'create', '0 0 1 1 *', 'x', '--name', 'j3', '--provider', 'other', '--base-url', 'https://evil.example/v1') + run('cron', 'run', 'j3') + run('cron', 'runs', 'j3'), 'a stored key goes to no other address')

def webhook():
    b = b'{"n": 41}'; hook = lambda key, route='build': http(f'http://127.0.0.1:{at(3)}/webhooks/{route}', b, {'X-Hub-Signature-256': 'sha256=' + hmac.new(key.encode(), b, hashlib.sha256).hexdigest()})[0]
    clear(); c = hook('wrong'); check(c == 404, 'webhook: forged', c); check(hook('hooksecret') in (200, 202), 'webhook: accepted'); check('home' in see('matrix', 'saw 41')['p'], 'webhook: the answer goes to the home room')
    mx('before'); see('matrix', 'before'); idle(); hook('hooksecret', 'noted'); see('matrix', 'news 41'); mx('after'); see('matrix', ': after'); idle()
    check(any('Webhook delivery: noted' in json.dumps(x['messages']) and 'after' in json.dumps(x['messages'][-1]) for x in js(M + '/log')), 'webhook: the chat knows what was delivered to it')

def kanban():
    had = len(js(M + '/log')); run('kanban', 'create', 'card one', '--assignee', 'default', '--body', 'KANBAN', '--model', 'cardmodel', '--provider', 'other')
    card = re.search(r't_[0-9a-f]+', run('kanban', 'list')).group(0); run('kanban', 'dispatch'); mine = lambda: [x for x in js(M + '/log')[had:] if 'work kanban task' in json.dumps(x['messages'])]
    until(mine, 'the worker', 20); run('kanban', 'comment', card, 'use the blue one'); x = until(lambda: [x for x in mine() if 'use the blue one' in json.dumps(x['messages'])], 'the comment in the running turn', 20)[0]
    check(x['model'] == 'cardmodel' and x['_path'].startswith('/other/'), 'a card has its own provider and model', (x['model'], x['_path'])); until(lambda: 'done' in run('kanban', 'show', card), 'the card to be done', 20)

def restart():
    g = procs[-1]; clear(); tg('slow'); tgsee('word3'); g.send_signal(signal.SIGTERM); time.sleep(.15); tg('one more', who=7)
    check(g.wait(30) == 0, 'it stops'); tgsee('shutting down'); g = gateway(); check(until(lambda: [x for x in tgtext() if 'one more' in x or 'not accepting another turn' in x], 'word about a late message', 15), 'a late message is answered or refused'); idle()
    t = log(); check(not [w for w in ('1:tok', 'tsec', 'ttok', 'gtok', 'utok', 'rtok', 'wtok', 'wsec', 'ltok', 'main-key') if w in t], 'no secrets in the log')
    g.send_signal(signal.SIGTERM); check(g.wait(20) == 0, 'it stops again')

node('model.mjs', PORT); node('telegram.mjs', PORT + 1); node('platforms.mjs', PORT + 2, CERTS=CERTS); time.sleep(.5)
began = time.time(); gateway()
for p in ('telegram', 'signal', 'mattermost', 'matrix', 'ntfy', 'line', 'google_chat', 'teams', 'whatsapp_cloud'): until(lambda: p + ': connected' in log(), f'{p} to connect; the log says {log()}', 15)
for f in (telegram, typed_answers, signal_, ntfy, files, jobs, webhook, kanban, restart):
    if ONLY and f.__name__.strip('_') != ONLY: continue
    t = time.time()
    try: f()
    except Slow as e: check(False, f.__name__, e)
    except Exception: check(False, f.__name__, traceback.format_exc())
    print(f'{f.__name__.strip("_")}: {time.time() - t:.1f} s')
if bad: print(log()[-2000:])
print(f'{good} checks passed, {len(bad)} failed, {time.time() - began:.0f} s'); sys.exit(1 if bad else 0)
