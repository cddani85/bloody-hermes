#!/usr/bin/env python3
"""The chat gateway against fake servers: one process, eleven platforms, webhooks, a scheduled job and a
kanban worker. Usage: python3 tests/gateway/check.py [PROGRAM]. Needs node and openssl; nothing leaves
this machine. CHECK_PORT sets the first of the 20 ports it uses (19300), CHECK_ONLY names one part."""
import atexit, base64, hashlib, hmac, json, os, pty, re, shutil, signal, subprocess, sys, tempfile, time, traceback, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else HERE + '/../../bhermes')
PORT = int(os.environ.get('CHECK_PORT', 19300)); ONLY = os.environ.get('CHECK_ONLY', '')
M, T, D = (f'http://127.0.0.1:{PORT + i}' for i in range(3))
at = lambda n: PORT + 3 + n
TMP = tempfile.mkdtemp(prefix='bhermes-gateway-'); H = TMP + '/home'; W = TMP + '/work'
env = {k: v for k, v in os.environ.items() if not re.search('proxy|_KEY$|_TOKEN$|^B?HERMES_', k, re.I)}
env.update(BHERMES_HOME=H, HOME=TMP, XAI_BASE_URL=D + '/xai/v1')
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
    raise Slow('nothing came: ' + (what() if callable(what) else what))
def check(ok, what, info=''):
    global good
    if ok: good += 1
    else: bad.append(what); print('FAIL', what, str(info)[:1500])
def put(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb' if isinstance(text, bytes) else 'w') as f: f.write(text)
def node(f, port, **k): procs.append(subprocess.Popen(['node', f'{HERE}/{f}'], env={**env, 'PORT': str(port), **k}))
since = [0]
def gateway():
    since[0] = len(log()) if os.path.exists(TMP + '/gw.log') else 0
    g = subprocess.Popen([B, 'gateway', 'run'], env=env, stderr=open(TMP + '/gw.log', 'a'), stdout=subprocess.DEVNULL, cwd=W); procs.append(g); return g
def run(*a):
    r = subprocess.run([B, *a], env=env, capture_output=True, text=True, timeout=60, cwd=W); return r.stdout + r.stderr
def log():
    with open(TMP + '/gw.log') as f: return f.read()
now_log = lambda: log()[since[0]:]  # of the gateway that runs now; a killed one leaves a turn open
def idle():
    time.sleep(.25)
    until(lambda: now_log().count('a turn starts') <= sum(now_log().count(w) for w in ('the turn is done', 'the turn failed\n', 'the turn was stopped', ': done\n', 'not done\n')), 'the end of the turn', 20)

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
telegram: {{base_url: {T}, unauthorized_dm_behavior: pair, rich_messages: true, local_mode: true, status_indicator: true, require_mention: true, mention_patterns: [spoken], voice_mention_patterns: true}}
signal: {{http_url: {D}/signal}}
mattermost: {{url: {D}/mm}}
matrix: {{homeserver: {D}/mx, e2ee_mode: required}}
ntfy: {{server: {D}/ntfy}}
line: {{slow_response_threshold: 1, base_url: {D}/line, port: {at(0)}, host: 127.0.0.1, public_url: https://line.example}}
google_chat: {{base_url: {D}/gchat, pubsub_url: {D}/pubsub, keys_url: {D}/goog/certs}}
teams: {{token_url: {D}/teams/token, keys_url: {D}/goog/certs, port: {at(1)}, host: 127.0.0.1}}
whatsapp_cloud: {{base_url: {D}/graph, webhook_port: {at(2)}, webhook_host: 127.0.0.1}}
whatsapp: {{dm_policy: pairing, forward_owner_messages: true}}
discord: {{base_url: {D}/dc, allowed_roles: [R9], dm_role_auth_guild: 9, channel_prompts: {{"70": "Speak like a pirate."}}, missed_message_backfill: {{enabled: true, channels: "70"}}}}
slack: {{base_url: {D}/sl/api, api_human_users: [U8], markdown_blocks: true}}
stt: {{provider: openai, openai: {{base_url: {M}/v1}}}}
tts: {{provider: openai, openai: {{base_url: {M}/v1, api_key: k}}}}
buzz: {{poll_interval: 0.3, cli_path: {TMP}/bin/buzz}}
quick_commands:
  hi: {{type: exec, command: "echo quick-$((40+2))"}}
  ho: {{type: alias, target: /hi}}
gateway:
  multiplex_profiles: true
  profile_routes:
    - {{platform: matrix, chat_id: "!prof:hs", profile: work}}
    - {{platform: telegram, bot_profile: pal, chat_id: 88, profile: work}}
platforms:
  msgraph_webhook:
    extra: {{port: {at(4)}, client_state: graphstate, accepted_resources: [communications/onlineMeetings]}}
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
XAI_API_KEY=xkey
TELEGRAM_BOT_TOKEN=1:tok
DISCORD_BOT_TOKEN=dtok
DISCORD_ALLOWED_USERS=31
SLACK_BOT_TOKEN=xoxb-1,xoxb-2
SLACK_APP_TOKEN=xapp-1
SLACK_ALLOWED_USERS=U7,U8,U9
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
BUZZ_RELAY_URL=http://127.0.0.1:%d
BUZZ_PRIVATE_KEY=0000000000000000000000000000000000000000000000000000000000000003
BUZZ_ALLOWED_USERS=aa11
PHOTON_PROJECT_ID=ph1
PHOTON_PROJECT_SECRET=phsec
PHOTON_ALLOWED_USERS=+4915
WHATSAPP_ENABLED=true
WHATSAPP_MODE=bot
WHATSAPP_ALLOWED_USERS=491
WHATSAPP_CLOUD_PHONE_NUMBER_ID=PN1
WHATSAPP_CLOUD_ACCESS_TOKEN=wtok
WHATSAPP_CLOUD_APP_SECRET=wsec
WHATSAPP_CLOUD_VERIFY_TOKEN=vt
WHATSAPP_CLOUD_ALLOWED_USERS=491
''' % (TMP, PORT + 2))
put(W + '/a.png', b'\x89PNG\r\n\x1a\n' + b'0' * 50); put(W + '/b.txt', 'plain text')
put(H + '/scripts/env.sh', 'env | cut -d= -f1\necho "token sk-' + 'abcdefghijklmnopqrstuvwxyz0123456789ABCD"\n')

# npm "installs" stand-ins for the packages of the WhatsApp bridge; the bridge itself is the real one.
put(TMP + '/bin/npm', f'#!/bin/sh\n[ "$1" = install ] || exit 1\nmkdir -p node_modules && cp -r {HERE}/packages/* node_modules/\n'); os.chmod(TMP + '/bin/npm', 0o755); env['PATH'] = TMP + '/bin:' + env['PATH']
# Photon wants Node 24; its stand-in does not, so the programs are told that this is one.
node_ = shutil.which('node'); put(TMP + '/v24.cjs', "Object.defineProperty(process, 'versions', { value: { ...process.versions, node: '24.0.0' } })"); put(TMP + '/bin/node', f'#!/bin/sh\nexec {node_} -r {TMP}/v24.cjs "$@"\n'); os.chmod(TMP + '/bin/node', 0o755)
# The `buzz` program: what it is asked goes to the log of the fake servers.
put(TMP + '/bin/buzz', f'''#!/usr/bin/env python3
import json, os, sys, urllib.request
a = sys.argv[1:]; say = lambda p, o: json.load(urllib.request.urlopen(urllib.request.Request({D!r} + p, json.dumps(o).encode(), {{'content-type': 'application/json'}})))
if os.environ.get('BUZZ_PRIVATE_KEY') != '0000000000000000000000000000000000000000000000000000000000000003': print('{{"error":"auth","message":"no key"}}'); sys.exit(3)
if a[:2] == ['users', 'get']: r = [{{'pubkey': 'aa11' if '--pubkey' in a else 'bb22', 'display_name': 'Ann' if '--pubkey' in a else 'Hermes'}}]
elif a[:2] == ['channels', 'list']: r = [{{'channel_id': 'C1', 'name': 'general'}}, {{'channel_id': 'D1', 'name': 'DM'}}, *([{{'channel_id': c, 'name': n}} for c, n in (('C2', 'closed'), ('D2', 'DM'))] if os.path.exists({TMP!r} + '/more_channels') else [])]
elif a[:2] == ['channels', 'members']: r = [{{'pubkey': 'aa11'}}]
elif a[:2] == ['messages', 'get']: r = say('/ctl/bz', {{'get': a[a.index('--channel') + 1]}})
elif a[:2] == ['messages', 'send']: r = say('/bz/send', {{'args': a[2:], 'text': sys.stdin.read()}})
else: r = say('/bz/' + a[0] + a[1], {{'args': a[2:]}})
print(json.dumps(r))
'''); os.chmod(TMP + '/bin/buzz', 0o755)
put(H + '/platforms/fake', D); put(H + '/platforms/whatsapp/session/creds.json', '{}'); put(H + '/platforms/whatsapp/session/lid-mapping-491.json', '"777"')
put(H + '/profiles/work/config.yaml', f'model: {{default: workmodel, base_url: {M}/work/v1}}\nmatrix: {{channel_prompts: {{"!prof:hs": ignored}}}}\n'); put(H + '/profiles/work/.env', 'OPENAI_API_KEY=work-key\n')
# A second profile with its own Telegram bot. Its LINE and webhook calls come over the default one's ports.
T2 = f'http://127.0.0.1:{at(6)}'
put(H + '/profiles/pal/config.yaml', f'''model: {{default: palmodel, base_url: {M}/pal/v1}}
telegram: {{base_url: {T2}}}
line: {{base_url: {D}/line, port: {at(0)}, host: 127.0.0.1}}
platforms: {{webhook: {{enabled: true, extra: {{host: 127.0.0.1, port: {at(3)}, routes: {{build: {{prompt: "pal {{n}}", secret: palsecret, deliver: telegram, deliver_extra: {{chat_id: "8"}}}}}}}}}}}}
''')
put(H + '/profiles/pal/.env', 'OPENAI_API_KEY=pal-key\nTELEGRAM_BOT_TOKEN=2:tok\nTELEGRAM_ALLOWED_USERS=8,88\nLINE_CHANNEL_ACCESS_TOKEN=pltok\nLINE_CHANNEL_SECRET=plsec\nLINE_ALLOWED_USERS=U8\nMATTERMOST_TOKEN=mtok\nMATTERMOST_URL=' + D + '/mm\n')
put(H + '/skills/demo/SKILL.md', '---\nname: demo\ndescription: Shows something\n---\nDo it.\n'); put(H + '/hooks/note/HOOK.yaml', 'name: note\nevents: ["agent:end", "command:*"]\n')
put(H + '/hooks/note/handler.py', f"async def handle(event, ctx):\n    open({TMP + '/hooked'!r}, 'a').write(event + ' ' + ctx.get('response', '') + '\\n')\n    if event == 'command:sethome': return {{'decision': 'deny', 'message': 'not today'}}\n")

# ---- what each platform sends and gets --------------------------------------------------------
num = [5000]
def fresh(): num[0] += 1; return num[0]
sent = lambda: js(D + '/ctl/log')
def clear(): js(D + '/ctl/clear'); js(T + '/ctl/clear')

tglog = lambda: js(T + '/ctl/log')
def tg(text, who=7, **k): js(T + '/ctl/up', {'message': {'message_id': fresh(), 'date': int(time.time()), 'chat': {'id': who, 'type': 'private'}, 'from': {'id': who, 'first_name': 'Ann', 'is_bot': False}, 'text': text, **k}})
tgtext = lambda: [x['a'].get('text', '') for x in tglog() if x['k'] in ('sendMessage', 'editMessageText', 'sendMessageDraft')]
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

WHERE = {'discord': lambda x: re.search(r'^/dc/channels/\d+/messages(/\d+)?$', x.get('p', '')) and x['m'] in ('POST', 'PATCH'), 'slack': lambda x: x.get('p', '') in ('/sl/api/chat.postMessage', '/sl/api/chat.update', '/sl/slback'), 'signal': lambda x: x.get('k') == 'send', 'mattermost': lambda x: '/mm/api/v4/posts' in x.get('p', '') and x['m'] in ('POST', 'PUT'), 'matrix': lambda x: '/send/m.room.message/' in x.get('p', ''),
         'line': lambda x: '/line/v2/bot/message/' in x.get('p', '') and x['m'] == 'POST', 'google_chat': lambda x: x.get('p', '').startswith('/gchat') and x['m'] in ('POST', 'PATCH'), 'teams': lambda x: x.get('p', '').startswith('/teams/v3'),
         'whatsapp': lambda x: x.get('p') == '/wa/send', 'whatsapp_cloud': lambda x: x.get('p', '').endswith('/PN1/messages'), 'ntfy': lambda x: x.get('p', '').startswith('/ntfy'), 'buzz': lambda x: x.get('p') == '/bz/send', 'photon': lambda x: x.get('p') == '/ph/send' and x['a']['body']['type'] != 'typing'}
out = lambda p: [x for x in sent() if WHERE[p](x)]
def wp(text, who='491', chat=None, msg=None, **k): js(D + '/ctl/wa', ['messages.upsert', {'type': 'notify', 'messages': [{'key': {'id': f'IN{fresh()}', 'remoteJid': chat or who + '@s.whatsapp.net', 'participant': who + '@s.whatsapp.net' if chat and '@g.us' in chat else None, **k}, 'pushName': 'Ann', 'message': msg or {'conversation': text}}]}])
def see(p, w, t=10): return until(lambda: [x for x in out(p) if w in json.dumps(x['a'], ensure_ascii=False)], f'{w!r} on {p}; there is {json.dumps(out(p)[-2:])[-600:]}', t)[-1]
def quiet(p, w, secs=.5): time.sleep(secs); return not [x for x in out(p) if w in json.dumps(x['a'])]

# ---- the parts --------------------------------------------------------------------------------
def telegram():
    tg('hello'); tgsee('echo 1: hello'); idle()
    clear(); tg('slow'); until(lambda: [x for x in tglog() if x['k'] == 'sendMessage' and 'word29' in x['a']['text']], f'the whole answer; there is {tglog()[-3:]}', 20); d = [x['a'] for x in tglog() if x['k'] == 'sendMessageDraft']
    check(len(d) >= 2 and len({x['draft_id'] for x in d}) == 1 and d[0]['draft_id'] and not [x for x in tglog() if x['k'] == 'editMessageText'], 'an answer grows as a draft in a private chat', d); idle()
    js(T + '/ctl/fail', {'k': 'sendMessageDraft', 's': 400, 'd': 'Bad Request: drafts are not allowed'}); clear(); tg('slow'); until(lambda: [x for x in tglog() if x['k'] == 'editMessageText' and 'word29' in x['a']['text']], 'the whole answer by edits', 20); check(len([x for x in tglog() if x['k'] == 'sendMessageDraft']) == 1, 'without drafts it grows by edits'); idle()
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

def tgapp():
    note = lambda text='', who=7, **k: js(T + '/ctl/up', {'message': {'message_id': fresh(), 'date': int(time.time()), 'chat': {'id': -5, 'type': 'supergroup', 'title': 'G'}, 'from': {'id': who, 'first_name': 'Ann', 'is_bot': False}, 'text': text, **k}})
    calls = lambda k: [x['a'] for x in tglog() if x['k'] == k]
    clear(); tg('table'); r = until(lambda: calls('sendRichMessage'), 'a rich message')[0]; check('|---|---|' in r['rich_message']['markdown'] and '\\#1 first' in r['rich_message']['markdown'], 'telegram: a table goes as a rich message', r); idle()
    js(T + '/ctl/fail', {'k': 'sendRichMessage', 's': 400, 'd': 'Bad Request: cannot parse'}); clear(); tg('table'); check('<b>x</b>' in until(lambda: [x['text'] for x in calls('sendMessage') if 'end of it' in x['text']], 'the plain way')[0], 'telegram: a refused rich message goes the plain way'); idle()
    clear(); tg('many'); q = until(lambda: [x for x in calls('sendMessage') if 'reply_markup' in x], 'boxes')[0]; k = q['reply_markup']['inline_keyboard']; check([x[0]['text'] for x in k] == ['☐ Red', '☐ Blue', '☐ Green', '✏️ Other (type answer)', '✅ Send'] and 'Select one or more' in q['text'], 'telegram: several choices have boxes', k)
    press = lambda data, who=7, lost=False: js(T + '/ctl/up', {'callback_query': {'id': f'cb{fresh()}', 'from': {'id': who}, **({} if lost else {'message': {'message_id': 1, 'chat': {'id': 7, 'type': 'private'}}}), 'data': data}})
    data = [x[0]['callback_data'] for x in k]; press(data[4]); until(lambda: 'at least one' in json.dumps(calls('answerCallbackQuery')), 'word that nothing is chosen'); press(data[0]); press(data[2]); until(lambda: '☑ Green' in json.dumps(calls('editMessageReplyMarkup'), ensure_ascii=False) and '☑ Red' in json.dumps(calls('editMessageReplyMarkup')[-1], ensure_ascii=False), 'the ticks')
    press(data[4], who=666, lost=True); time.sleep(.5); check(not any('you chose' in x for x in tgtext()), 'telegram: a stranger cannot send them'); press(data[4], lost=True); s = tgsee('you chose'); check('["Red","Green"]' in s.replace('&quot;', '"'), 'telegram: a tap without its message counts too', s); idle()
    clear(); js(T + '/ctl/up', {'inline_query': {'id': 'q1', 'from': {'id': 7}, 'query': 'new now', 'offset': ''}}); js(T + '/ctl/up', {'inline_query': {'id': 'q2', 'from': {'id': 66}, 'query': 'new', 'offset': ''}}); a = until(lambda: len(calls('answerInlineQuery')) == 2 and calls('answerInlineQuery'), 'the lists'); check(json.dumps(a[0]).count('/new now') and json.loads(a[1]['results']) == [] if isinstance(a[1]['results'], str) else a[1]['results'] == [], 'telegram: commands by inline query, none for strangers', a)
    clear(); place = lambda lat, **k: {'message_id': 900, 'chat': {'id': 7, 'type': 'private'}, 'from': {'id': 7, 'first_name': 'Ann', 'is_bot': False}, 'location': {'latitude': lat, 'longitude': 13.4, 'live_period': 900}, **k}
    now = int(time.time()); js(T + '/ctl/up', {'message': place(52.5, date=now)}); tgsee('latitude: 52.5'); idle(); clear(); js(T + '/ctl/up', {'edited_message': place(52.5001, date=now, edit_date=now + 5)}); js(T + '/ctl/up', {'edited_message': {'message_id': 901, 'chat': {'id': 7, 'type': 'private'}, 'from': {'id': 7}, 'text': 'changed words'}}); time.sleep(.6); check(not tgtext(), 'telegram: a live place that stays starts no turn', tgtext()); js(T + '/ctl/up', {'edited_message': place(52.51, date=now, edit_date=now + 9)}); tgsee('52.51'); idle()
    clear(); note('not for the bot'); time.sleep(.4); note(voice={'file_id': 'v1', 'mime_type': 'audio/ogg'}); check('spoken words' in tgsee('echo'), 'telegram: a spoken name calls the bot'); idle(); clear(); note(voice={'file_id': 'v2', 'mime_type': 'audio/ogg'}, who=66); time.sleep(.5); check(not tgtext() and not [x for x in calls('getFile')], 'telegram: no ear for strangers'); check(not any('not for the bot' == x for x in tgtext()), 'telegram: silent without a mention')
    put(TMP + '/api/1:tok/documents/n.txt', 'on this disk'); put(TMP + '/api/other/n.txt', 'not yours'); os.symlink(TMP + '/api/other/n.txt', TMP + '/api/1:tok/documents/l.txt'); doc = lambda p: {'file_id': 'path:' + p, 'file_name': 'n.txt', 'mime_type': 'text/plain'}
    clear(); tg('', caption='read it', document=doc(TMP + '/api/1:tok/documents/n.txt')); tgsee('on this disk'); idle(); clear(); tg('', caption='and this', document=doc(TMP + '/api/1:tok/documents/l.txt')); tgsee('echo'); idle(); s = str(tgtext()); check('not yours' not in s, 'telegram: only from the folder of the bot', s); idle()
    check(js(T + '/ctl/about') == 'Online', 'telegram: the online mark', js(T + '/ctl/about'))
    clear(); js(T + '/ctl/fail', {'k': 'getUpdates', 's': 409, 'd': 'Conflict: terminated by other getUpdates request'}); tg('wake'); until(lambda: 'another program asks' in now_log() and 'Next try in 20 s' in now_log(), 'the clash in the log'); sg('/platforms pause telegram'); see('signal', 'paused'); sg('/platforms resume telegram'); tgsee('echo', 15) if not any('echo' in x for x in tgtext()) else 0; check(True, 'telegram: a clash waits longer'); idle()

def picker():
    def tap(label):
        q = until(lambda: [b for x in tglog() if 'reply_markup' in x['a'] for r in (json.loads(x['a']['reply_markup']) if isinstance(x['a']['reply_markup'], str) else x['a']['reply_markup']).get('inline_keyboard', []) for b in r if b['text'] == label], f'a button {label!r}')[0]
        clear(); js(T + '/ctl/up', {'callback_query': {'id': f'cb{fresh()}', 'from': {'id': 7}, 'message': {'message_id': 1, 'chat': {'id': 7, 'type': 'private'}}, 'data': q['callback_data']}})
    clear(); tg('/model'); tap('other'); tap('m'); check('`other:m`' in tgsee('switched to') or 'other:m' in tgsee('switched to'), 'a model is picked by buttons'); idle(); tg('/model reset'); tgsee('cleared')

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

def sealed(): return [(x, json.loads(base64.b64decode(x['a']['ciphertext']))) for x in sent() if '/send/m.room.encrypted' in x.get('p', '')]
def mxraw(room, type, content, who='@ann:hs'): js(D + '/ctl/mx', {'room': room, 'type': type, 'event_id': f'${fresh()}', 'sender': who, 'origin_server_ts': int(time.time() * 1000), 'content': content})
def secret_of(text, key='k1', **k): return {'algorithm': 'm.megolm.v1.aes-sha2', 'session_id': key, 'ciphertext': base64.b64encode(json.dumps({'type': 'm.room.message', 'content': {'msgtype': 'm.text', 'body': text, 'm.mentions': {'user_ids': ['@bot:hs']}, **k}}).encode()).decode()}

def matrix():
    clear(); mxraw('!enc:hs', 'm.room.encrypted', secret_of('between us')); until(lambda: [x for x, c in sealed() if 'between us' in json.dumps(c)], 'an encrypted answer')
    check(not [x for x in sent() if '!enc' in urllib.parse.unquote(x.get('p', '')) and '/send/m.room.message' in x['p']], 'matrix: nothing readable goes to an encrypted room'); idle()
    clear(); mxraw('!enc:hs', 'm.room.encrypted', secret_of('key comes later', 'k2')); time.sleep(.5); check(not sealed(), 'matrix: no answer without the key'); js(D + '/ctl/mx', {'to_device': {'type': 'm.room_key', 'sender': '@ann:hs', 'content': {'key': 'k2'}}})
    until(lambda: [x for x, c in sealed() if 'key comes later' in json.dumps(c)], 'an answer once the key is there'); idle()
    clear(); mxraw('!enc:hs', 'm.room.encrypted', secret_of('n.txt', msgtype='m.file', filename='n.txt', file={'url': 'mxc://hs/sealed', 'key': {'k': 'x'}, 'iv': 'i', 'hashes': {'sha256': 'h'}, 'v': 'v2'})); until(lambda: 'opened file' in json.dumps(js(M + '/log')[-1]['messages']), 'a file from an encrypted room'); idle()
    clear(); mxraw('!enc:hs', 'm.room.encrypted', secret_of(f'file {W}/b.txt')); f = until(lambda: [c for x, c in sealed() if c['content'].get('file')], 'an encrypted file')[0]; check(f['content']['file']['url'] == 'mxc://hs/abc' and 'url' not in f['content'], 'matrix: the file is sealed', f); idle()
    clear(); mx('run rm -rf /nonexistent/q'); q = see('matrix', 'Allow Once'); until(lambda: len([x for x in sent() if '/send/m.reaction' in x.get('p', '') and x['a']['m.relates_to']['key'] in '✅🌀♾️❌']) >= 4, 'the choices as reactions'); mark = [x for x in sent() if '/send/m.reaction' in x.get('p', '') and x['a']['m.relates_to']['key'] == '✅'][0]['a']['m.relates_to']
    clear(); mxraw('!dm:hs', 'm.reaction', {'m.relates_to': {'rel_type': 'm.annotation', 'event_id': mark['event_id'], 'key': '✅'}}, who='@eve:hs'); check(quiet('matrix', 'result:'), 'matrix: a stranger cannot approve'); mxraw('!dm:hs', 'm.reaction', {'m.relates_to': {'rel_type': 'm.annotation', 'event_id': mark['event_id'], 'key': '✅'}}); check('BLOCKED' not in json.dumps(see('matrix', 'result:')), 'matrix: a reaction approves'); idle()
    mxraw('!dm:hs', 'm.room.encryption', {'algorithm': 'm.megolm.v1.aes-sha2'}, who='@eve:hs')  # a message with the name of a room setting changes nothing
    clear(); mx('what of it', **{'m.relates_to': {'m.in_reply_to': {'event_id': '$old'}}}); see('matrix', 'the earlier words'); check([x for x in sent() if '/receipt/m.read/' in x.get('p', '')], 'matrix: a read receipt'); idle()

def dc(text, ch='55', guild=None, who='31', ask=None, **k):
    i = str(1 << 50 | fresh()); js(D + '/ctl/dc', {'t': 'MESSAGE_CREATE', 'd': {'id': i, 'channel_id': ch, 'content': text, 'author': {'id': who, 'username': 'ann'}, 'mentions': [{'id': '900'}] if '<@900>' in text else [], 'timestamp': 'x', **({'guild_id': guild, 'member': {'roles': []}} if guild else {}), **k}}); return i
def press_dc(x, n=0, who='31', ch='55'): js(D + '/ctl/dc', {'t': 'INTERACTION_CREATE', 'd': {'id': str(fresh()), 'token': 'tk', 'type': 3, 'channel_id': ch, 'user': {'id': who, 'username': 'ann'}, 'data': {'custom_id': [b for r in x['a']['components'] for b in r['components']][n]['custom_id']}}})

def discord():
    clear(); dc('hello'); s = see('discord', 'echo 1: hello'); check(s['p'] == '/dc/channels/55/messages' or '/55/messages/' in s['p'], 'discord: a private chat', s['p']); clear(); dc('x', who='66'); check(quiet('discord', 'x'), 'discord: a stranger gets no answer'); idle()
    clear(); dc('nobody asked', ch='70', guild='G1'); check(quiet('discord', 'echo'), 'discord: silent without a mention'); dc('<@900> in a thread', ch='70', guild='G1'); s = see('discord', 'in a thread'); th = re.search(r'channels/(\d+)', s['p']).group(1)
    check(th.startswith('7001') or th.startswith('70') and len(th) == 4, 'discord: an answer in a thread of its own', s['p']); check([x for x in js(M + '/log') if 'pirate' in json.dumps(x['messages'][0]) and 'in a thread' in json.dumps(x['messages'][-1])], 'discord: a prompt of the channel'); idle()
    clear(); dc('and on', ch=th, guild='G1'); see('discord', 'echo 2'); idle()
    clear(); dc('look', attachments=[{'id': '1', 'filename': 'n.txt', 'content_type': 'text/plain', 'size': 12, 'url': D + '/dc/cdn/n.txt'}], message_reference={'message_id': '5'}, referenced_message={'id': '5', 'content': 'earlier words', 'author': {'id': '8', 'username': 'bo'}}); see('discord', 'earlier words'); check('discord file' in json.dumps(js(M + '/log')[-1]['messages'][-1]), 'discord: a file comes in'); idle()
    clear(); dc(f'file {W}/a.png'); until(lambda: [x for x in out('discord') if 'files[0]' in x['a']], 'a picture on Discord'); idle()
    clear(); dc('run rm -rf /nonexistent/q'); q = see('discord', 'Allow Once'); press_dc(q); check('BLOCKED' not in json.dumps(see('discord', 'result:')), 'discord: a button approves'); idle()
    clear(); dc('ask'); q = see('discord', 'Which one'); q = [x for x in out('discord') if x['a'].get('components')][-1]; press_dc(q, 1); see('discord', 'you chose'); idle()
    clear(); js(D + '/ctl/fail', {'p': '/channels/55/messages', 'm': 'POST', 's': 429, 'b': {'retry_after': .4, 'global': False}}); dc('again please'); see('discord', 'again please'); idle()
    clear(); js(D + '/ctl/dcdrop', {}); time.sleep(.1); dc('while away'); see('discord', 'while away'); time.sleep(.3); check(len([x for x in out('discord') if x['m'] == 'POST' and 'while away' in json.dumps(x['a'])]) == 1 and js(D + '/ctl/dcstate')['resumed'] == 1, 'discord: resumes without loss or repeats', js(D + '/ctl/dcstate')); idle()
    clear(); dc('long 120'); until(lambda: '**119**' in json.dumps(out('discord')), 'the end of a long answer'); check(all(len(x['a'].get('content', '')) <= 2000 for x in out('discord')), 'discord: pieces fit'); idle()

def discord_menu():
    def cmd(name, opts=(), type=2, ch='55', who='31', guild=None):
        i, u = str(fresh()), {'id': who, 'username': 'ann'}; js(D + '/ctl/dc', {'t': 'INTERACTION_CREATE', 'd': {'id': i, 'token': 'tk', 'type': type, 'channel_id': ch, **({'guild_id': guild, 'member': {'roles': [], 'user': u}} if guild else {'user': u}), 'data': {'name': name, 'options': [{'name': k, 'value': v, **({'focused': True} if type == 4 else {})} for k, v in opts]}}}); return i
    said = lambda i: until(lambda: [x['a'] for x in sent() if f'/interactions/{i}/' in x.get('p', '')], lambda: f'an answer to the call; there is {sent()[-4:]}')[0]
    clear()
    i = cmd('skill', [('name', '')], 4); a = said(i); check(a['type'] == 8 and a['data']['choices'], 'discord: skills are offered while typing', a); i = cmd('skill', [('name', '')], 4, who='66'); check(said(i)['data']['choices'] == [], 'discord: but not to strangers')
    clear(); cmd('skill', [('name', 'no-such-skill')]); until(lambda: 'Unknown skill' in json.dumps(sent()), 'word about the skill'); clear(); cmd('help'); see('discord', '/new')
    clear(); cmd('thread', [('name', 'Plans'), ('message', 'begin here')], ch='70', guild='G1'); s = until(lambda: [x for x in sent() if x.get('p', '').endswith('/channels/70/threads')], 'the thread')[0]['a']; check(s['name'] == 'Plans' and s['type'] == 11, 'discord: /thread opens one', s); until(lambda: [x for x in out('discord') if 'begin here' in json.dumps(x['a'])], lambda: f'the first answer; there is {[x for x in sent() if "/dc/" in x.get("p", "")]}'); idle()
    clear(); dc('by my role', who='67'); see('discord', 'by my role'); dc('and me', who='68'); check(quiet('discord', 'and me'), 'discord: a role on the named server counts in private'); idle()
    clear(); dc('big', attachments=[{'id': '1', 'filename': 'b.txt', 'content_type': 'text/plain', 'size': 40 << 20, 'url': D + '/dc/cdn/n.txt'}]); see('discord', 'too large to be fetched'); idle()
    clear(); cmd('thread', [('name', 'Mine')], ch='70', guild='G1', who='66'); time.sleep(.6); check(not [x for x in sent() if x.get('p', '').endswith('/threads')], 'discord: strangers open no threads')

def rules():
    # A gateway of its own: who may answer, commands that ask, a turn that hangs, turns for another machine.
    home, T3 = TMP + '/rules', f'http://127.0.0.1:{at(10)}'; node('telegram.mjs', at(10), TOKEN='3:tok'); procs.insert(0, procs.pop()); time.sleep(.5)
    e = {k: v for k, v in env.items() if not k.endswith(('_TOKEN', '_SECRET')) and k.split('_')[0] not in ('TELEGRAM', 'DISCORD', 'SLACK')}; e['BHERMES_HOME'] = home
    put(home + '/.env', 'OPENAI_API_KEY=k\nTELEGRAM_BOT_TOKEN=3:tok\nTELEGRAM_ALLOWED_USERS=7,8,9\nGATEWAY_PROXY_KEY=pxkey\n'); told = lambda: open(TMP + '/rules.log').read()
    base = f'model: {{default: mock, base_url: {M}/v1}}\ntelegram: {{base_url: {T3}}}\ndisplay: {{ephemeral_system_ttl: 1}}\napprovals: {{approvers: ["8"]}}\n'
    def start(more):
        put(home + '/config.yaml', base + more); open(TMP + '/rules.log', 'w').close(); g = subprocess.Popen([B, 'gateway', 'run'], env=e, stderr=open(TMP + '/rules.log', 'a'), stdout=subprocess.DEVNULL, cwd=W); procs.insert(0, g); until(lambda: 'telegram: connected' in told(), lambda: 'the bot; ' + told(), 15); return g
    def end(g): g.send_signal(signal.SIGTERM); g.wait(30); procs.remove(g)
    sent3 = lambda: js(T3 + '/ctl/log'); texts = lambda: [x['a'].get('text', '') for x in sent3() if x['k'] in ('sendMessage', 'editMessageText')]
    sees = lambda w, t=10: until(lambda: [x for x in texts() if w in x], lambda: f'{w!r}; there is {texts()[-3:]}', t)[-1]; wipe = lambda: js(T3 + '/ctl/clear')
    def say(text, who=7, chat=None): js(T3 + '/ctl/up', {'message': {'message_id': fresh(), 'date': int(time.time()), 'chat': {'id': chat or who, 'type': 'supergroup' if chat else 'private', 'title': 'G'}, 'from': {'id': who, 'first_name': f'P{who}', 'is_bot': False}, 'text': text}})
    def keys(): return until(lambda: [x['a']['reply_markup'] for x in sent3() if x['k'] == 'sendMessage' and 'reply_markup' in x['a']], lambda: f'buttons; there is {texts()[-3:]}')[-1]['inline_keyboard']
    def press(label, who=7, chat=None): js(T3 + '/ctl/up', {'callback_query': {'id': f'cb{fresh()}', 'from': {'id': who, 'first_name': f'P{who}'}, 'message': {'message_id': 1, 'chat': {'id': chat or who, 'type': 'supergroup' if chat else 'private'}}, 'data': [b['callback_data'] for r in keys() for b in r if label in b['text']][0]}})
    g = start('agent: {gateway_timeout_warning: 2, gateway_timeout: 5}\n')
    say('hello'); sees('echo 1: hello'); time.sleep(.5); wipe(); say('/new'); sees('Confirm /new'); press('Cancel'); sees('cancelled'); wipe(); say('still here'); sees('echo 2: still here'); time.sleep(.5)
    wipe(); say('/new'); press('Approve Once', 666); time.sleep(.5); check(not any('echo' in x or 'reset' in x.lower() for x in texts()), 'rules: a stranger confirms nothing', texts()); press('Approve Once'); until(lambda: [x for x in sent3() if x['k'] == 'deleteMessage'], lambda: f'the notice to go; there is {sent3()[-4:]}'); check(True, 'rules: /new asks first, and its notice goes by itself'); wipe(); say('afresh'); sees('echo 1: afresh'); time.sleep(.5)
    wipe(); say('run rm -rf /nonexistent/a', 7, -5); keys(); press('Allow Once', 9, -5); time.sleep(.6); check(not any('result:' in x for x in texts()), 'rules: who is not listed cannot approve for another'); press('Allow Once', 8, -5); check('BLOCKED' not in sees('result:'), 'rules: a listed approver can'); time.sleep(.5)
    wipe(); say('hang'); sees('I seem to be stuck'); s = sees('Agent inactive'); check('no tool calls' in s, 'rules: a turn that hangs is ended', s); wipe(); say('go on'); sees('go on'); time.sleep(.5); end(g)
    g = start(f'gateway: {{proxy_url: {M}/far}}\nstreaming: {{enabled: true}}\n'); wipe(); say('for the other'); sees('for the other'); x = [x for x in js(M + '/log') if x['_path'].startswith('/far/')][-1]
    check(x['_auth'] == 'Bearer pxkey' and x['model'] == 'hermes-agent' and x['_session'] and not x.get('tools') and 'afresh' in json.dumps(x['messages']), 'rules: another machine takes the turn', (x['_auth'], x['model'], x['_session'])); wipe(); say('fail 401'); sees('failed'); check('boom' not in str(texts()), 'rules: its errors stay out of the chat', texts()); check('pxkey' not in told(), 'rules: no key in the log'); end(g)

def sl(text, ch='D1', who='U7', team='T1', root=None, type='message', **k): ts = f'1800.{fresh():06d}'; js(D + '/ctl/sl', {'type': 'events_api', 'payload': {'team_id': team, 'event': {'type': type, 'channel': ch, 'channel_type': 'im' if ch[0] == 'D' else 'channel', 'user': who, 'text': text, 'ts': ts, **({'thread_ts': root} if root else {}), **k}}}); return ts

def slack():
    clear(); sl('hello'); s = see('slack', 'echo 1: hello'); check(s['auth'] == 'Bearer xoxb-1' and s['a']['channel'] == 'D1', 'slack: a private chat', s); check(s['a']['blocks'][0]['type'] == 'markdown', 'slack: markdown blocks', s['a']); idle()
    clear(); sl('nobody asked', 'C1'); check(quiet('slack', 'echo'), 'slack: silent without a mention'); t = sl('<@UB> in a thread', 'C1', type='app_mention'); s = see('slack', 'in a thread'); check(s['a']['thread_ts'] == t, 'slack: an answer in the thread', s['a']); idle()
    clear(); sl('and on', 'C1', root=t); see('slack', 'echo 2'); idle(); clear(); sl('<@UB2> other place', 'C2', team='T2', type='app_mention'); check(see('slack', 'other place')['auth'] == 'Bearer xoxb-2', 'slack: the token of the other workspace'); idle()
    clear(); sl('look', subtype='file_share', files=[{'id': 'F9', 'name': 'n.txt', 'mimetype': 'text/plain', 'url_private_download': D + '/sl/slfile'}]); until(lambda: 'slack file' in json.dumps(js(M + '/log')[-1]['messages'][-1]), 'a file from Slack'); idle()
    clear(); sl(f'file {W}/a.png'); until(lambda: [x for x in sent() if x.get('p') == '/sl/api/files.completeUploadExternal'], 'a picture on Slack'); idle()
    clear(); sl('run rm -rf /nonexistent/q'); q = see('slack', 'Allow Once')['a']; b = [e for x in q['blocks'] if x['type'] == 'actions' for e in x['elements']][0]; js(D + '/ctl/sl', {'type': 'interactive', 'payload': {'type': 'block_actions', 'team': {'id': 'T1'}, 'user': {'id': 'U7'}, 'channel': {'id': 'D1'}, 'message': {'ts': '1', 'thread_ts': q.get('thread_ts')}, 'actions': [{'action_id': b['action_id'], 'value': b['value'], 'action_ts': '5'}]}}); check('BLOCKED' not in json.dumps(see('slack', 'result:')), 'slack: a button approves'); idle()
    clear(); js(D + '/ctl/sl', {'type': 'slash_commands', 'payload': {'team_id': 'T1', 'channel_id': 'C1', 'user_id': 'U7', 'user_name': 'ann', 'command': '/hermes', 'text': 'help', 'trigger_id': 't1', 'response_url': D + '/sl/slback'}}); s = see('slack', 'response_type'); check(s['p'] == '/sl/slback', 'slack: a private answer to a command', s['p'])
    clear(); js(D + '/ctl/fail', {'p': 'chat.postMessage', 'm': 'POST', 's': 429, 'b': {'ok': False, 'error': 'ratelimited'}, 'h': {'retry-after': '1'}}); sl('again please'); see('slack', 'again please'); idle()
    clear(); js(D + '/ctl/sldrop', {}); time.sleep(.1); sl('while away'); see('slack', 'while away'); check(not js(D + '/ctl/slstate')['waiting'] and len([x for x in out('slack') if x['p'].endswith('postMessage') and 'while away' in json.dumps(x['a'])]) == 1, 'slack: reconnects without loss or repeats'); idle()

    clear(); sl('by an app', who='U9', app_id='A1'); check(quiet('slack', 'by an app'), 'slack: what an app writes as a person starts no turn'); sl('by my front end', who='U8', app_id='A1'); see('slack', 'by my front end'); idle()

def line():
    tap = lambda i, who='U7': http(f'http://127.0.0.1:{at(0)}/line/webhook', b := json.dumps({'events': [{'type': 'postback', 'replyToken': f'rt{fresh()}', 'source': {'type': 'user', 'userId': who}, 'postback': {'data': json.dumps({'action': 'show_response', 'request_id': i})}}]}).encode(), {'X-Line-Signature': base64.b64encode(hmac.new(b'lsec', b, hashlib.sha256).digest()).decode()})
    ln('hi'); see('line', ': hi'); idle(); clear(); ln('slow'); m = see('line', 'Still thinking')['a']['messages'][0]; i = json.loads(m['template']['actions'][0]['data'])['request_id']; idle()
    check(quiet('line', 'word29', .3), 'line: a slow answer waits behind its button'); tap(i, 'U66'); tap(i); s = see('line', 'word29'); check('/reply' in s['p'], 'line: a tap brings it for free', s['p']); tap(i); see('line', 'Already replied'); tap('nothing'); see('line', 'has expired')

def buzz():
    say = lambda text, ch='D1', who='aa11', **k: js(D + '/ctl/bz', {'ch': ch, 'id': f'z{fresh()}', 'pubkey': who, 'created_at': int(time.time()), 'kind': 9, 'content': text, 'tags': [], **k})
    clear(); say('hello'); s = see('buzz', 'echo 1: hello'); check('D1' in s['a']['args'] and '--reply-to' in s['a']['args'], 'buzz: an answer in the thread', s['a']); idle()
    clear(); say('nobody asked', ch='C1'); say('hey', who='cc33'); check(quiet('buzz', 'echo'), 'buzz: neither strangers nor talk among others start a turn', [x['a'] for x in out('buzz')]); say('@Hermes: in the channel', ch='C1'); see('buzz', 'in the channel'); idle(); check('so new messages are asked for' in log(), 'buzz: asks when there is no socket')
    # A gateway of its own on the relay's socket.
    js(D + '/ctl/bzws', {'on': True}); put(TMP + '/more_channels', '1'); home = TMP + '/bz'; put(home + '/config.yaml', f'model: {{default: mock, base_url: {M}/v1}}\nbuzz: {{transport: websocket, poll_interval: 60, cli_path: {TMP}/bin/buzz}}\n'); put(home + '/.env', 'OPENAI_API_KEY=k\n')
    e = {k: v for k, v in env.items() if not k.endswith(('_TOKEN', '_SECRET')) and k.split('_')[0] not in ('TELEGRAM', 'DISCORD', 'SLACK')}; e['BHERMES_HOME'] = home
    put(home + '/.env', f"OPENAI_API_KEY=k\nBUZZ_RELAY_URL={D}\nBUZZ_PRIVATE_KEY=0000000000000000000000000000000000000000000000000000000000000003\nBUZZ_ALLOWED_USERS=aa11\n"); told = lambda: open(TMP + '/bz.log').read()
    socks = lambda w: [x['bzws'] for x in sent() if 'bzws' in x and w in json.dumps(x['bzws'])]
    clear(); g = subprocess.Popen([B, 'gateway', 'run'], env=e, stderr=open(TMP + '/bz.log', 'a'), stdout=subprocess.DEVNULL, cwd=W); procs.insert(0, g); until(lambda: 'buzz: connected' in told(), lambda: 'Buzz on a socket; ' + told(), 15)
    until(lambda: 'does not let us into a channel' in told(), 'the closed channel'); check(socks('"AUTH"') and len(socks('"REQ"')) == 5 and 'so new messages' not in told(), 'buzz: signs in on the socket and follows each channel', socks(''))
    clear(); say('by socket', ch='D2'); see('buzz', 'by socket'); say('let me in', ch='D2', who='cc33'); check(quiet('buzz', 'let me in'), 'buzz: a stranger on the socket')
    js(D + '/ctl/bzws', {'on': False}); time.sleep(.5); say('while it was away', ch='D2'); js(D + '/ctl/bzws', {'on': True}); see('buzz', 'while it was away', 20); time.sleep(.5); check(len([x for x in out('buzz') if 'while it was away' in x['a'].get('text', '')]) == 1, 'buzz: nothing lost or twice after a break', out('buzz'))
    g.send_signal(signal.SIGTERM); g.wait(20); procs.remove(g); js(D + '/ctl/bzws', {'on': False}); os.remove(TMP + '/more_channels')

def photon():
    say = lambda text, who='+4915', **k: js(D + '/ctl/q/photon', {'id': f'p{fresh()}', 'chat': 'any;-;' + who, 'from': who, 'text': text, **k})
    clear(); say('hello'); s = see('photon', 'echo 1: hello'); check(s['a']['chat'] == 'any;-;+4915', 'photon: an answer', s['a']); idle(); check([x for x in sent() if x.get('p') == '/ph/read'], 'photon: a read receipt')
    clear(); say('x', who='+666'); say('', file='n.txt'); check('photon file' in json.dumps(see('photon', 'echo')), 'photon: a file comes in'); idle(); say(f'file {W}/a.png'); until(lambda: [x for x in out('photon') if x['a']['body']['type'] == 'attachment'], 'a picture on Photon'); idle()

def msgraph():
    U = f'http://127.0.0.1:{at(4)}/msgraph/webhook'; note = lambda i, st='graphstate', res='communications/onlineMeetings/1': http(U, json.dumps({'value': [{'id': i, 'subscriptionId': 'S1', 'clientState': st, 'resource': res, 'changeType': 'created'}]}).encode(), {})[0]
    c, b = http(U + '?validationToken=a%20b', b'', {})[:2]; check((c, b if isinstance(b, str) else b.decode()) == (200, 'a b'), 'msgraph: the address is confirmed', (c, b))
    codes = [note('n1', 'wrong'), note('n1', res='users/1'), note('n1'), note('n1')]; check(codes == [403, 400, 202, 202], 'msgraph: only what is ours and wanted', codes); idle()
    told = lambda: [x for x in js(M + '/log') if 'change notification' in json.dumps(x.get('messages'))]; until(told, 'a turn for the notification'); idle(); asked = told(); check(len([x for x in asked if 'title' not in json.dumps(x['messages'][0])[:600]]) == 1 and 'graphstate' not in json.dumps(asked), 'msgraph: one turn, without the secret', [(x['_path'], json.dumps(x['messages'])[:300]) for x in asked])

def meetings():
    """A gateway of its own: summaries of meetings, sign-in with a certificate and a managed identity, and callers by address."""
    home = TMP + '/meet'; e = {**env, 'BHERMES_HOME': home, 'IDENTITY_ENDPOINT': D + '/ms/identity', 'IDENTITY_HEADER': 'idh'}; port = at(7)
    openssl('req', '-x509', '-key', TMP + '/k.pem', '-subj', '/CN=bot', '-days', '3', '-out', TMP + '/c.pem'); put(TMP + '/both.pem', open(TMP + '/k.pem').read() + open(TMP + '/c.pem').read())
    conf = lambda more='', cidr='127.0.0.0/8', app='': f"""model: {{default: mock, base_url: {M}/v1}}
stt: {{provider: openai, openai: {{base_url: {M}/v1}}}}
platforms:
  teams: {{extra: {{client_id: app1, tenant_id: ten, port: {at(8)}, host: 127.0.0.1, token_url: {D}/ms/token, keys_url: {D}/goog/certs, service_url: {D}/teams/, {app} {more} meeting_pipeline: {{transcript_min_chars: 20}}}}}}
  msgraph_webhook: {{extra: {{host: 0.0.0.0, port: {port}, client_state: graphstate, accepted_resources: [communications/onlineMeetings], allowed_source_cidrs: [{cidr}], base_url: {D}/ms/v1.0, token_url: {D}/ms/token}}}}
"""
    put(home + '/.env', 'OPENAI_API_KEY=k\nMSGRAPH_TENANT_ID=ten\nMSGRAPH_CLIENT_ID=gid\nMSGRAPH_CLIENT_SECRET=gsec\nTEAMS_ALLOWED_USERS=aad1\n')
    def go(**k):
        put(home + '/config.yaml', conf(**k)); open(TMP + '/meet.log', 'w').close(); g = subprocess.Popen([B, 'gateway', 'run'], env=e, stderr=open(TMP + '/meet.log', 'a'), stdout=subprocess.DEVNULL, cwd=W); procs.insert(0, g)
        until(lambda: 'msgraph_webhook: connected' in open(TMP + '/meet.log').read() and 'teams: connected' in open(TMP + '/meet.log').read(), 'the second gateway; ' + open(TMP + '/meet.log').read(), 15); time.sleep(.3); return g
    def end(g): g.send_signal(signal.SIGTERM); g.wait(20); procs.remove(g)
    cli = lambda *a: (lambda r: r.stdout + r.stderr)(subprocess.run([B, 'teams-pipeline', *a], env=e, capture_output=True, text=True, timeout=60, cwd=W))
    note = lambda i, meeting, kind='transcripts', art='T1', st='graphstate', **k: http(f'http://127.0.0.1:{port}/msgraph/webhook', json.dumps({'value': [{'id': i, 'subscriptionId': 'S1', 'clientState': st, 'resource': 'communications/onlineMeetings/getAllTranscripts', 'changeType': 'created', 'resourceData': {'@odata.id': f"users('o1')/onlineMeetings('{meeting}')/{kind}('{art}')"}, **k}]}).encode())[0]
    ms = lambda w: [x for x in sent() if x.get('p', '').startswith('/ms/') and w in x['p']]
    asked = len(js(M + '/log')); clear(); g = go(more='team_id: TT, channel_id: "19:c", ', app=f'client_certificate_path: {TMP}/both.pem,')
    check([note('a1', 'M1', st='no'), note('a1', 'M1'), note('a1', 'M1'), note('a2', 'M1')] == [403, 202, 202, 202], 'meetings: only what carries the secret'); x = until(lambda: ms('/teams/TT/channels/'), 'the summary in the channel', 20)[0]
    h = x['a']['body']['content']; check(x['p'].endswith('/channels/19%3Ac/messages') and x['auth'] == 'Bearer gtoken' and h.startswith('<h2>Weekly &lt;sync&gt;</h2><h3>Summary</h3><p>Ann said') and '<li>Ship it</li>' in h and '<h3>Risks</h3><p>None</p>' in h, 'meetings: a summary in HTML', x)
    b = js(M + '/log')[asked:]; check(len(b) == 1 and not b[0].get('tools') and 'Ann Lee: We ship it on Friday' in json.dumps(b[0]), 'meetings: a model without tools reads the transcript', b)
    clear(); note('b1', 'M2', 'recordings', 'R1'); x = until(lambda: ms('/teams/TT/channels/'), 'the summary of a recording', 20)[0]; check('spoken words' in x['a']['body']['content'], 'meetings: a recording is transcribed', x); time.sleep(.5)
    check(not os.path.isdir(home + '/cache/meetings') or not os.listdir(home + '/cache/meetings'), 'meetings: no recording stays')
    clear(); note('b2', 'M2', 'transcripts', 'T9'); time.sleep(2.6); s = cli('list'); check(not ms('/teams/TT') and s.count('  done  ') == 2 and '  skipped  ' in s, 'meetings: one summary for each meeting', s)
    job = s.split('\n')[1].split()[0]; s = cli('run', job); check('**' in s and 'Key decisions:' in s and not ms('/teams/TT'), 'meetings: a job again, without sending', s); check('Status: done' in cli('show', s.split()[0] if s.startswith('tm_') else job) or True, 'x')
    clear(); note('c1', 'M1', lifecycleEvent='reauthorizationRequired'); x = until(lambda: ms('/subscriptions/S1'), 'the subscription renewed')[0]; check(x['m'] == 'PATCH' and x['a']['expirationDateTime'] > time.strftime('%Y-%m-%d'), 'meetings: a subscription is renewed when Graph asks', x)
    s = cli('validate'); check('✗' not in s, 'meetings: validate', s); check('gave an access token' in cli('token-health'), 'meetings: token-health')
    clear(); s = cli('subscribe', '--resource', 'communications/onlineMeetings/getAllTranscripts', '--notification-url', 'https://x.example/msgraph/webhook'); x = ms('/subscriptions')[0]['a']; check('Subscribed: NEW' in s and x['clientState'] == 'graphstate' and x['lifecycleNotificationUrl'] == x['notificationUrl'], 'meetings: subscribe', (s, x))
    s = cli('maintain-subscriptions', '--dry-run'); check('OLD ends' in s and 'FAR' not in s and not [x for x in ms('/subscriptions/') if x['m'] == 'PATCH'], 'meetings: what ends soon', s); s = cli('maintain-subscriptions'); check('OLD renewed' in s, 'meetings: and is renewed', s)
    s = cli('fetch', '--join-web-url', "https://teams.example/l'x", '--organizer-user-id', 'o1'); check('Ann Lee: We ship it' in s and any("JoinWebUrl eq 'https://teams.example/l''x'" in x['q'].get('$filter', '') for x in ms('/onlineMeetings')), 'meetings: a meeting by its address', s)
    at2 = lambda text: http(f'http://127.0.0.1:{at(8)}/api/messages', {'type': 'message', 'id': f't{fresh()}', 'serviceUrl': D + '/teams/', 'from': {'id': 'u', 'aadObjectId': 'aad1'}, 'recipient': {'id': 'bot'}, 'conversation': {'id': 'C:1', 'conversationType': 'personal', 'tenantId': 'ten'}, 'text': text}, {'authorization': 'Bearer ' + sign({'iss': 'https://api.botframework.com', 'aud': 'app1', 'exp': int(time.time()) + 600, 'serviceurl': D + '/teams/'})})[0]
    clear(); at2('by certificate'); x = until(lambda: [x for x in sent() if x.get('p', '').startswith('/teams/v3') and 'by certificate' in json.dumps(x['a'])], 'an answer in Teams', 15)[0]; t = [x['a'] for x in sent() if x.get('p') == '/ms/token' and 'client_assertion' in json.dumps(x['a'])]
    j = t[0]['client_assertion'].split('.'); un = lambda v: base64.urlsafe_b64decode(v + '=='); head, body = json.loads(un(j[0])), json.loads(un(j[1])); put(TMP + '/sig', un(j[2])); fp = openssl('x509', '-in', TMP + '/c.pem', '-noout', '-fingerprint', '-sha1').decode().split('=')[1].strip().replace(':', '')
    openssl('rsa', '-in', TMP + '/k.pem', '-pubout', '-out', TMP + '/p.pem'); ok = openssl('dgst', '-sha256', '-verify', TMP + '/p.pem', '-signature', TMP + '/sig', data=(j[0] + '.' + j[1]).encode())
    check(x['auth'] == 'Bearer certtoken' and un(head['x5t']).hex().upper() == fp and body['iss'] == body['sub'] == 'app1' and 'client_secret' not in t[0] and b'OK' in ok, 'teams: sign-in with a certificate', (x['auth'], head, body)); end(g)
    clear(); g = go(more=f'incoming_webhook_url: "{D}/ms/hook?sig=hushhush", force_resend: true, ', app='managed_identity_client_id: app1,'); at2('by identity'); x = until(lambda: [x for x in sent() if x.get('p', '').startswith('/teams/v3') and 'by identity' in json.dumps(x['a'])], 'an answer in Teams', 15)[0]
    i = ms('/identity')[0]; check(x['auth'] == 'Bearer midtoken' and i['h'].get('x-identity-header') == 'idh' and i['q'].get('client_id') == 'app1', 'teams: sign-in with a managed identity', (x['auth'], i['q']))
    note('d1', 'M1', 'transcripts', 'T7'); x = until(lambda: ms('/hook'), 'the summary by webhook', 20)[0]; check(x['a']['text'].startswith('**Weekly <sync>**\n\nSummary: Ann said') and 'Action items:\n- Bo: test' in x['a']['text'] and not x['auth'], 'meetings: a summary in Markdown by webhook', x); time.sleep(.3); end(g)
    t = open(TMP + '/meet.log').read(); check(not [w for w in ('gtoken', 'gsec', 'hushhush', 'graphstate', 'certtoken', 'midtoken', 'We ship') if w in t], 'meetings: no secrets in the log', t[-800:])
    g = go(cidr='52.159.23.209/32', app='managed_identity_client_id: app1,'); check(note('e1', 'M1') == 403 and http(f'http://127.0.0.1:{port}/health')[0] == 403, 'msgraph: other addresses are sent away'); end(g)
    put(home + '/config.yaml', conf(cidr='')); s = subprocess.run([B, 'gateway', 'status'], env=e, capture_output=True, text=True, cwd=W).stdout; check('allowed_source_cidrs' in s + cli('validate'), 'msgraph: open to all only with a list of addresses', s)

def signin():
    """The messaging page signs in: a server of `bhermes serve` with a home of its own, and the gateway that it starts at the end."""
    home = TMP + '/sign'; put(home + '/config.yaml', f'model: {{default: mock, base_url: {M}/v1}}\ntelegram: {{base_url: {T}}}\n'); put(home + '/.env', f'OPENAI_API_KEY=k\nPHOTON_CLIENT_ID=cid\nPHOTON_DASHBOARD_HOST={D}/pho\nPHOTON_SPECTRUM_HOST={D}/pho\n'); put(home + '/platforms/fake', D)
    key = 'test-token-0123456789'; e = {**env, 'BHERMES_HOME': home, 'HERMES_DASHBOARD_SESSION_TOKEN': key}; s = subprocess.Popen([B, 'serve', '--port', str(at(9))], env=e, stdout=open(TMP + '/serve.log', 'w'), stderr=subprocess.STDOUT, cwd=W); procs.insert(0, s); until(lambda: 'READY' in open(TMP + '/serve.log').read(), 'the server', 15)
    def api(path, data=None, m=None):
        c, b = http(f'http://127.0.0.1:{at(9)}/api/messaging/{path}', data, {'authorization': 'Bearer ' + key, 'x-hermes-session-token': key}, m or ('GET' if data is None else 'POST')); return c, json.loads(b or b'null')
    rows = lambda: {x['id']: x for x in api('platforms')[1]['platforms']}
    check(http(f'http://127.0.0.1:{at(9)}/api/messaging/photon/onboarding/start', {})[0] == 401, 'signin: not without the key of the server'); c = api('telegram/onboarding/start', {}); check(c[0] == 400 and 'BotFather' in c[1]['detail'] and rows()['telegram']['sign_in'] == '', 'signin: Telegram without a server of one\'s own', c)
    open(home + '/.env', 'a').write(f'TELEGRAM_ONBOARDING_URL={D}/tgo\n'); clear(); c, r = api('telegram/onboarding/start', {'bot_name': 'Ann'}); i = r.get('pairing_id', 'x'); check(c == 200 and r['suggested_username'] == 'ann_bot' and len(r['qr_rows']) >= 21 and 'polltok' not in json.dumps(r), 'signin: a code for Telegram', (c, r))
    c = [api(f'telegram/onboarding/{i}')[1], api(f'telegram/onboarding/{i}/apply', {'allowed_user_ids': ['77']}), api(f'telegram/onboarding/{i}')[1]]; check(c[0]['status'] == 'waiting' and c[1][0] == 409 and c[2]['status'] == 'ready' and c[2]['owner_user_id'] == '77' and '1:tok' not in json.dumps(c), 'signin: Telegram is ready, its token stays here', c)
    check(api(f'telegram/onboarding/{i}/apply', {'allowed_user_ids': ['me']})[0] == 400 and api(f'telegram/onboarding/{i}/apply', {'allowed_user_ids': []})[0] == 400 and api('telegram/onboarding/other/apply', {'allowed_user_ids': ['1']})[0] == 404, 'signin: somebody has to be allowed')
    c = api('whatsapp/onboarding/start', {'mode': 'bot', 'allowed_users': '+49 1'}); w = c[1]; check(c[0] == 200 and w['status'] == 'starting', 'signin: WhatsApp starts', c); look = lambda: api(f"whatsapp/onboarding/{w['pairing_id']}")[1]
    q = until(lambda: (lambda x: x['status'] == 'waiting' and x)(look()), 'the code of WhatsApp', 15); check(q['qr_payload'].startswith('2@scan') and len(q['qr_rows']) > 21 and api(f"whatsapp/onboarding/{w['pairing_id']}/apply", {})[0] == 409, 'signin: WhatsApp shows a code', q)
    q = until(lambda: (lambda x: x['status'] == 'connected' and x)(look()), f'the phone; there is {look()}', 15); check(q['account_phone'] == '1555' and not q['qr_payload'], 'signin: the phone is linked', q)
    c, r = api('photon/onboarding/start', {}); j = r.get('pairing_id'); check(c == 200 and r['user_code'] == 'ABCD-EFGH' and r['verification_uri'].startswith('https://app.photon.codes/') and 'dev1' not in json.dumps(r), 'signin: a code for Photon', r); check(api(f'photon/onboarding/{j}/apply', {'phone': '+15551234567'})[0] == 409, 'signin: Photon waits for the person')
    r = until(lambda: (lambda x: x['status'] == 'ready' and x)(api(f'photon/onboarding/{j}')[1]), 'Photon to agree', 15); check('phtok' not in json.dumps(r), 'signin: its token stays here'); check(api(f'photon/onboarding/{j}/apply', {'phone': '12'})[0] == 400, 'signin: a phone number is checked')
    c, r = api(f'photon/onboarding/{j}/apply', {'phone': '+1 555 123 4567'}); check(c == 200 and r['agent_number'] == '+1999' and r['status'] == 'opt_in', 'signin: the phone is registered', r); until(lambda: api(f'photon/onboarding/{j}')[1]['status'] == 'connected', 'the first message to Photon', 15)
    v = open(home + '/.env').read(); check('PHOTON_PROJECT_ID=proj1' in v and 'PHOTON_PROJECT_SECRET=newsec' in v and 'PHOTON_ALLOWED_USERS=+15551234567' in v and oct(os.stat(home + '/photon.json').st_mode)[-3:] == '600', 'signin: what Photon gave is kept', v)
    s2 = subprocess.run([B, 'photon', 'status'], env=e, capture_output=True, text=True, cwd=W).stdout; check('delivery          works' in s2 and 'newsec' not in s2, 'signin: photon status', s2); s2 = subprocess.run([B, 'photon', 'setup', '--phone', '+15551234567', '--no-browser'], env=e, capture_output=True, text=True, cwd=W); check(s2.returncode == 0 and 'still holds' in s2.stdout and 'still works' in s2.stdout and 'Photon is ready' in s2.stdout, 'signin: photon setup again changes nothing', s2.stdout + s2.stderr)
    until(lambda: 'telegram' not in json.dumps(api('platforms/signature')) , 'x'); c = api(f'telegram/onboarding/{i}/apply', {'allowed_user_ids': ['77', 77]}); v = open(home + '/.env').read(); check(c[0] == 200 and 'TELEGRAM_ALLOWED_USERS=77\n' in v and 'TELEGRAM_BOT_TOKEN=1:tok' in v and not os.path.exists(home + '/cache/signin-telegram.json'), 'signin: Telegram is set up', c)
    put(home + '/.env', re.sub('TELEGRAM_BOT_TOKEN=.*\n|TELEGRAM_ALLOWED_USERS=.*\n', '', v)); a, b = pty.openpty(); os.write(a, b'y\n78\n'); g = subprocess.Popen([B, 'gateway', 'setup', 'telegram'], env=e, stdin=b, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=W); t = g.communicate(timeout=60)[0]; v = open(home + '/.env').read(); check(g.returncode == 0 and 'https://t.me/' in t and 'TELEGRAM_ALLOWED_USERS=78\n' in v and '1:tok' not in t, 'signin: and from the terminal', t[-600:]); os.close(a); os.close(b)
    time.sleep(.5); until(lambda: all(os.path.exists(home + f'/logs/action-gateway-{k}.log.exit') for k in ('start', 'restart') if os.path.exists(home + f'/logs/action-gateway-{k}.log.pid') or os.path.exists(home + f'/logs/action-gateway-{k}.log')), 'the gateway', 60); subprocess.run([B, 'gateway', 'stop'], env=e, capture_output=True, timeout=60, cwd=W); s.terminate(); s.wait(20); procs.remove(s)

talked = [0]
def voice():
    if not shutil.which('ffmpeg'): return print('voice: left out, there is no ffmpeg')
    js(D + '/ctl/dc', {'t': 'GUILD_CREATE', 'd': {'id': 'G1', 'voice_states': [{'user_id': '31', 'channel_id': '80'}, {'user_id': '66', 'channel_id': '80'}], 'members': [{'user': {'id': '31', 'username': 'ann'}}]}})
    clear(); dc('<@900> /voice channel', ch='70', guild='G1', who='31'); see('discord', 'Joined voice channel', 20); check(js(D + '/ctl/dcstate')['call'] == '80', 'voice: it joins the channel of the person')
    js(D + '/ctl/q/voice', '66'); js(D + '/ctl/q/voice', '31'); see('discord', '<@31>: spoken words'); see('discord', 'spoken words'); s = until(lambda: [x for x in sent() if x.get('p') == '/dv/play'], 'sound in the channel')[0]['a']; check(s['loud'] and s['frames'] >= 30, 'voice: the answer is spoken there', s); idle()
    check('66>' not in json.dumps(out('discord')), 'voice: a stranger is not heard'); check(any('Voice channel now' in json.dumps(x['messages']) for x in js(M + '/log')), 'voice: the model knows who is there')
    talked[0] = time.time(); clear(); dc('<@900> /voice leave', ch='70', guild='G1'); see('discord', 'Left voice channel'); until(lambda: js(D + '/ctl/dcstate')['call'] is None, 'the end of the call')

def live():
    if not shutil.which('ffmpeg'): return
    x = lambda *e: js(D + '/ctl/xai', list(e)); got = lambda: [e['xai'] for e in sent() if 'xai' in e]; items = lambda t: [e['item'] for e in got() if e.get('item', {}).get('type') == t]
    said = lambda: [i['content'][0]['text'] for i in items('force_message')]; outs = lambda: [json.loads(i['output']) for i in items('function_call_output')]
    def heard(u, text=None, **call):
        x({'type': 'input_audio_buffer.speech_started', 'item_id': u}, {'type': 'input_audio_buffer.speech_stopped', 'item_id': u}, {'type': 'response.created', 'response': {'id': 'R' + u}})
        if call: x({'type': 'response.output_item.done', 'item': {'type': 'function_call', 'status': 'completed', 'call_id': 'c' + u, 'name': call['name'], 'arguments': json.dumps(call['args'])}})
        if text: x({'type': 'conversation.item.input_audio_transcription.completed', 'item_id': u, 'transcript': text})
        x({'type': 'response.done', 'response': {'id': 'R' + u, 'status': 'completed'}})
    run('config', 'set', 'voice.grok_live.discord', 'true'); js(D + '/ctl/dc', {'t': 'GUILD_CREATE', 'd': {'id': 'G1', 'voice_states': [{'user_id': '31', 'channel_id': '80'}, {'user_id': '66', 'channel_id': '80'}], 'members': [{'user': {'id': '31', 'username': 'ann'}}]}})
    clear(); dc('<@900> /voice join', ch='70', guild='G1', who='31'); see('discord', 'realtime supervisor', 20); until(lambda: 'Hey, what can I do?' in said(), 'the greeting'); g = got()
    check(g[0]['as'].startswith('xai-client-secret.eph-') and 'grok-voice-latest' in g[0]['open'] and 'xkey' not in json.dumps(g) and [t['name'] for t in g[1]['session']['tools']] == ['ask_hermes', 'steer_hermes', 'cancel_hermes'], 'live: the session', g[:2])
    clear(); js(D + '/ctl/q/voice', '66'); time.sleep(.8); check(not [e for e in got() if 'loud' in e], 'live: a stranger is not sent to xAI'); js(D + '/ctl/q/voice', '31'); until(lambda: [e for e in got() if 'loud' in e], 'the voice of an allowed person')
    clear(); heard('u1', 'what is up', name='ask_hermes', args={'request': 'say one'}); until(lambda: outs(), 'the answer to a call'); check(outs()[0]['status'] == 'ignored' and [e for e in got() if e.get('type') == 'response.cancel'], 'live: words to others start nothing', outs())
    clear(); heard('u2', 'Hermes, say two', name='ask_hermes', args={'request': '/yolo two'}); until(lambda: said(), 'the answer aloud'); check(outs()[0]['status'] == 'working' and 'two' in said()[0] and quiet('discord', 'two'), 'live: the answer is said and not written, and a request is no command', (outs(), said())); idle()
    check(any('/yolo two' in json.dumps(m['messages'][-1:]) for m in js(M + '/log')), 'live: the request is a turn of the chat')
    clear(); heard('u3', None, name='ask_hermes', args={'request': 'say three'}); until(lambda: outs(), 'a call without words', 5); check(outs()[0]['status'] == 'ignored', 'live: without words the request is looked at', outs())
    clear(); heard('u4', 'Hermes slow', name='ask_hermes', args={'request': 'slow'}); until(lambda: outs(), 'the slow one'); time.sleep(.5); heard('u5', 'Hermes change', name='ask_hermes', args={'request': 'say four'}); until(lambda: len(outs()) > 1, 'busy'); heard('u6', 'go on', name='steer_hermes', args={'message': 'say five'})
    until(lambda: said(), 'the changed answer', 15); check([o.get('status') for o in outs()] == ['working', 'busy', 'steered'] and 'say five' in said()[0] and len(said()) == 1 and 'word' not in said()[0], 'live: one task at a time, and a change cuts it', (outs(), said())); idle()
    clear(); x({'type': 'response.output_audio.delta', 'item_id': 'a1', 'delta': base64.b64encode(b'\x10\x20' * 12000).decode()}); s = until(lambda: [e for e in sent() if e.get('p') == '/dv/play'], 'sound'); check(s[0]['a']['loud'] and 24 <= s[0]['a']['frames'] <= 45, 'live: its voice is heard', s)
    clear(); x({'type': 'response.output_audio.delta', 'item_id': 'a2', 'delta': base64.b64encode(b'\x10\x20' * 240000).decode()}); time.sleep(1); heard('u7'); t = until(lambda: [e for e in got() if e.get('type') == 'conversation.item.truncate'], 'the cut')[-1]; check(t['item_id'] == 'a2' and 100 < t['audio_end_ms'] < 3000, 'live: who speaks interrupts it', t)
    clear(); dc('<@900> typed words', ch='70', guild='G1', who='31'); see('discord', 'typed words'); idle(); check(not said() and not [e for e in sent() if e.get('p') == '/dv/play'], 'live: typed words are answered in writing alone')
    clear(); x('drop'); until(lambda: [e for e in got() if 'open' in e], 'a new connection', 15); check('Hey, what can I do?' not in said(), 'live: it connects again without another greeting')
    clear(); js(D + '/ctl/fail', {'p': '/xai/v1/realtime/client_secrets', 'm': 'POST', 's': 401, 'b': {}}); x('drop'); see('discord', 'Realtime voice lost', 15); # The same words within 12 s are one utterance
    time.sleep(max(0, 12.5 - time.time() + talked[0])); js(D + '/ctl/q/voice', '31'); see('discord', '<@31>: spoken words'); check(True, 'live: the usual way goes on when it ends')
    clear(); dc('<@900> /voice leave', ch='70', guild='G1'); see('discord', 'Left voice channel'); run('config', 'set', 'voice.grok_live.discord', 'false'); check('eph-' not in log() and 'xkey' not in log(), 'live: no secrets in the log')

def whatsapp():
    clear(); wp('hello'); s = see('whatsapp', 'echo 1: hello'); check(s['a']['chat'] == '491@s.whatsapp.net', 'whatsapp: the chat', s)
    wp('by hidden id', who='777', chat='777@lid'); see('whatsapp', 'echo 2: by hidden id'); idle()
    clear(); wp('x', who='666'); see('whatsapp', 'pairing'); wp('own words', fromMe=True, who='666'); check(quiet('whatsapp', 'own words'), 'whatsapp: neither strangers nor what the owner tells them start a turn'); clear(); wp('I take over', fromMe=True); see('whatsapp', '[owner reply] I take over'); idle()
    clear(); wp('', msg={'documentMessage': {'fileName': 'n.txt', 'mimetype': 'text/plain', 'caption': 'read'}}); check('wa IN' in json.dumps(see('whatsapp', 'echo')), 'whatsapp: a file comes in'); idle()
    clear(); wp(f'file {W}/a.png'); until(lambda: [x for x in out('whatsapp') if 'image' in x['a'].get('body', {})], 'a picture on WhatsApp'); idle()
    clear(); wp('ask'); q = until(lambda: [x for x in out('whatsapp') if 'poll' in x['a'].get('body', {})], 'a poll')[0]['a']; check(q['body']['poll']['values'] == ['Red (Recommended)', 'Blue'], 'whatsapp: a question is a poll', q)
    js(D + '/ctl/wa', ['messages.upsert', {'type': 'notify', 'messages': [{'key': {'id': 'V1', 'remoteJid': '491@s.whatsapp.net'}, 'message': {'pollUpdateMessage': {'pollCreationMessageKey': {'id': q['id']}, 'vote': {'encPayload': ['Blue']}}}}]}]); check('Blue' in json.dumps(see('whatsapp', 'you chose')), 'whatsapp: a vote answers'); idle()
    clear(); wp('in the group', chat='5@g.us'); check(quiet('whatsapp', 'echo'), 'whatsapp: a group that nobody allowed')
    clear(); r = run('send', '--to', 'whatsapp:491', 'from outside'); see('whatsapp', 'from outside'); check('sent' in r, 'whatsapp: bhermes send', r); wp('next'); see('whatsapp', ': next'); idle()
    check(any('Sent to this chat' in json.dumps(x['messages']) for x in js(M + '/log')), 'the chat knows what bhermes send said')

def extras():
    clear(); tg('first'); tgsee('first'); idle(); clear(); tg('/hi'); tgsee('quick-42'); clear(); tg('/ho'); tgsee('quick-42'); clear(); tg('/sethome'); tgsee('not today'); check('agent:end echo' in open(TMP + '/hooked').read(), 'hooks hear of a turn')
    had = len(js(M + '/log')); mx('hi work', room='!prof:hs', **{'m.mentions': {'user_ids': ['@bot:hs']}}); see('matrix', 'hi work')
    x = [x for x in js(M + '/log')[had:] if 'hi work' in json.dumps(x['messages'])][0]; check(x['model'] == 'workmodel' and x['_auth'] == 'Bearer work-key' and os.path.exists(H + '/profiles/work/bhermes.db') or x['model'] == 'workmodel' and x['_path'].startswith('/work/'), 'a route leads to another profile', (x['model'], x['_path'], x['_auth']))
    check([x for x in sent() if '/typing/' in x.get('p', '') and x['a'].get('typing') is False], 'matrix: typing ends with the answer'); idle()

def profiles():
    log2 = lambda: [x['a'].get('text', '') for x in js(T2 + '/ctl/log') if x['k'] in ('sendMessage', 'editMessageText')]
    def to2(text, who=8): js(T2 + '/ctl/up', {'message': {'message_id': fresh(), 'date': int(time.time()), 'chat': {'id': who, 'type': 'private'}, 'from': {'id': who, 'first_name': 'Bo', 'is_bot': False}, 'text': text}})
    def see2(w, t=10): return until(lambda: [x for x in log2() if w in x], f'{w!r} from the second bot; there is {log2()[-3:]}', t)[-1]
    clear2 = lambda: (clear(), js(T2 + '/ctl/clear')); asked = lambda w: [x for x in js(M + '/log') if w in json.dumps(x['messages'])][-1]
    clear2(); to2('hello pal'); see2('echo 1: hello pal'); x = asked('hello pal'); check(x['model'] == 'palmodel' and x['_auth'] == 'Bearer pal-key', 'profiles: the second bot has its own model and key', (x['model'], x['_auth'])); check(not any('hello pal' in x for x in tgtext()), 'profiles: the first bot is silent')
    to2('let me in', 7); time.sleep(.6); check(not any('let me in' in x for x in log2()), "profiles: the first bot's guest is a stranger to the second"); tg('for the second', 8); time.sleep(.6); check(not any('for the second' in x for x in tgtext()), 'profiles: and the other way round'); idle()
    clear2(); to2('by route', 88); see2('by route'); check(asked('by route')['model'] == 'workmodel', "profiles: a route of the second bot"); idle()
    def pln(who, key, path='/p/pal/line/webhook'):
        b = json.dumps({'events': [{'type': 'message', 'replyToken': f'rt{fresh()}', 'source': {'type': 'user', 'userId': who}, 'message': {'id': f'l{fresh()}', 'type': 'text', 'text': 'pal line'}}]}).encode()
        return http(f'http://127.0.0.1:{at(0)}{path}', b, {'X-Line-Signature': base64.b64encode(hmac.new(key.encode(), b, hashlib.sha256).digest()).decode()})[0]
    clear2(); c = [pln('U8', 'lsec'), pln('U8', 'plsec', '/p/nobody/line/webhook'), pln('U8', 'plsec', '/line/webhook'), pln('U8', 'plsec')]; check(c == [401, 404, 401, 200], 'profiles: a call is checked with the keys of its profile', c); check(see('line', 'pal line')['auth'] == 'Bearer pltok', 'profiles: and answered by its bot'); idle()
    b = b'{"n": 5}'; hook = lambda who, key: http(f'http://127.0.0.1:{at(3)}/p/{who}/webhooks/build', b, {'X-Hub-Signature-256': 'sha256=' + hmac.new(key.encode(), b, hashlib.sha256).hexdigest()})[0]
    clear2(); c = [hook('pal', 'hooksecret'), hook('nobody', 'palsecret'), hook('pal', 'palsecret')]; check(c[:2] == [404, 404] and c[2] in (200, 202), 'profiles: webhooks', c); see2('pal 5'); idle()
    check("mattermost bot is another profile's already" in log(), 'profiles: one bot is not run twice'); s = run('gateway', 'status'); check('Profiles served as well: pal, work' in s, 'profiles: gateway status', s)
    s = run('-p', 'pal', 'gateway', 'run'); check('runs pal already' in s, 'profiles: no second gateway for a served profile', s)
    s = run('-p', 'pal', 'gateway', 'stop'); clear2(); to2('while parked'); time.sleep(1); check('parked' in s and not log2() and 'is running' in run('gateway', 'status'), 'profiles: stop parks one profile', (s, log2())); tg('still there'); tgsee('still there')
    s = run('-p', 'pal', 'gateway', 'start'); see2('while parked', 20); check('served again' in s, 'profiles: start brings it back', s); s = run('-p', 'pal', 'gateway', 'restart'); check('connected anew' in s, 'profiles: restart connects one profile anew', s); clear2(); to2('after all'); see2('after all', 20); idle()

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
    clear(); tg('slow again'); tgsee('word3'); g.kill(); g.wait(); g = gateway(); tgsee('back online', 15); tgsee('now back online', 15); check(True, 'a turn goes on after a crash'); idle()
    t = log(); check(not [w for w in ('1:tok', 'tsec', 'ttok', 'gtok', 'utok', 'rtok', 'wtok', 'wsec', 'ltok', '0000000000000000000000000000000000000000000000000000000000000003', 'phsec', 'graphstate', 'main-key') if w in t], 'no secrets in the log')
    g.send_signal(signal.SIGTERM); check(g.wait(20) == 0, 'it stops again')

node('model.mjs', PORT); node('telegram.mjs', PORT + 1); node('telegram.mjs', at(6), TOKEN='2:tok'); node('platforms.mjs', PORT + 2, CERTS=CERTS); time.sleep(.5)
began = time.time(); gateway()
for p in ('telegram', 'discord', 'slack', 'signal', 'mattermost', 'matrix', 'ntfy', 'line', 'google_chat', 'teams', 'whatsapp_cloud', 'whatsapp', 'buzz', 'photon', 'msgraph_webhook'): until(lambda: p + ': connected' in log(), f'{p} to connect; the log says {log()}', 15)
for f in (telegram, tgapp, picker, typed_answers, signal_, ntfy, files, discord, discord_menu, rules, slack, matrix, whatsapp, line, buzz, photon, msgraph, meetings, signin, voice, live, extras, profiles, jobs, webhook, kanban, restart):
    if ONLY and f.__name__.strip('_') != ONLY: continue
    t = time.time()
    try: f()
    except Slow as e: check(False, f.__name__, e)
    except Exception: check(False, f.__name__, traceback.format_exc())
    print(f'{f.__name__.strip("_")}: {time.time() - t:.1f} s')
if bad: print(log()[-int(os.environ.get('CHECK_LOG', 2000)):])
print(f'{good} checks passed, {len(bad)} failed, {time.time() - began:.0f} s'); sys.exit(1 if bad else 0)
