"""The thorough comparison: bhermes against Hermes with a real hosted model, on a Mac, on your own ChatGPT plan.

Started by full.sh, which prepares the folder. Runs every small task 20 times and every real-world task 5 times with
each agent, in turns. Both agents get the same model, thinking, fast mode, prompts and files, settings folders of
their own, and a copy of your access token without the part that renews it, so your real sign-ins are not touched.
macOS keeps both away from the rest of your home folder (sandbox-exec). Every finished run is saved at once: start the
same command again and it goes on where it stopped. At a limit of the plan it waits.
"""
import argparse, base64, hashlib, http.server, json, os, platform, re, shutil, signal, statistics, subprocess, sys, tempfile, threading, time, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, 'real')]
ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('--base', default=os.path.expanduser('~/bloody-hermes-test')); ap.add_argument('--bhermes', default=''); ap.add_argument('--hermes', default='')
ap.add_argument('--model', default='gpt-6.2-sol'); ap.add_argument('--small', type=int, default=20); ap.add_argument('--real', type=int, default=5)
ap.add_argument('--only', default='', help='names of tasks, with commas'); ap.add_argument('--limit', type=int, default=900, help='seconds for one prompt')
ap.add_argument('--stand-in', action='store_true', help='rehearsal: a model on this computer that knows the answers'); ap.add_argument('--before', action='store_true', help='also run the bhermes of the last comparison, to see what changed'); ap.add_argument('--name', default='', help='keeps these results apart from others')
ap.add_argument('--no-fence', action='store_true'); ap.add_argument('--plan-at', default='', help='rehearsal: the address of a stand-in for the plan')
a = ap.parse_args()
TAG = '-' + a.name if a.name else ''; BASE = os.path.realpath(a.base); HOME = os.path.realpath(os.path.expanduser('~')); RUN = BASE + '/run'; REHEARSAL = bool(a.stand_in or a.plan_at); OUT = BASE + (f'/rehearsal{TAG}.jsonl' if REHEARSAL else f'/results{TAG}.jsonl')
os.environ['OSS'] = BASE + '/oss'; os.environ['GIT_CONFIG_GLOBAL'] = '/dev/null'; os.environ['PATH'] = BASE + '/py/bin:' + os.environ['PATH']
import tasks as real
from standin import Model
AGENTS = ('bhermes', 'before', 'hermes') if a.before else ('bhermes', 'hermes'); LABEL = {'bhermes': 'bhermes', 'before': 'before', 'hermes': 'Hermes'}

# ---- The small tasks: name -> files, prompt, check ----
SALES = {f'sales/{m}.csv': 'item,amount\n' + ''.join(f'{i},{k * (i + 3)}\n' for i in range(20)) for k, m in enumerate(('jan', 'feb', 'mar'), 1)}
TOTAL = str(sum(k * (i + 3) for k in (1, 2, 3) for i in range(20)))
BUG = {'prices.py': 'def total(items):\n    """Sum of price times count; a missing count means one."""\n    return sum(i["price"] * i.get("count", 0) for i in items)\n', 'README.md': 'Prices.\n'}
class Small:
    def __init__(self, files, prompt, check): self.files, self.prompts, self.ok = files, [prompt], check
    def setup(self, d):
        for n, t in self.files.items(): real.put(d, n, t)
    def check(self, d, answer): return '' if self.ok(d, answer) else f'answer: {answer.strip()[:200]!r}'
SMALL = {
    'answer': Small({}, 'Reply with the single word READY and nothing else.', lambda d, o: 'READY' in o),
    'read': Small(SALES, 'Add up the amount column of every file in the folder sales. Answer with the total only.', lambda d, o: TOTAL in o.replace(',', '')),
    'fix': Small(BUG, 'prices.py treats a missing count as zero, against its own description. Fix it and run it once to see that it works.',
                 lambda d, o: subprocess.run([real.PY, '-c', 'import prices; assert prices.total([{"price": 3}, {"price": 2, "count": 4}]) == 11'], cwd=d, capture_output=True).returncode == 0),
    'commands': Small({}, 'With one terminal command each, and not in one go: create the folder out, write the word one into out/1.txt, two into out/2.txt and three into out/3.txt, then list the folder. Then say done.',
                      lambda d, o: [(real.read(d, f'out/{n}.txt') or '').strip() for n in (1, 2, 3)] == ['one', 'two', 'three']),
}

# ---- What the stand-in does for each task. It also shows that every check accepts a right result ----
def solution(name, t):
    term = lambda *cs: [[('terminal', {'command': c})] for c in cs]; q = "'"
    if name == 'answer': return [([], 'READY')]
    if name == 'read': return [([[('read_file', {'path': f})] for f in SALES], TOTAL)]
    if name == 'fix': return [([[('read_file', {'path': 'prices.py'})], [('patch', {'path': 'prices.py', 'old_string': '"count", 0', 'new_string': '"count", 1'})]] + term('python3 -c "import prices"'), 'Fixed.')]
    if name == 'commands': return [(term('mkdir -p out', 'printf one > out/1.txt', 'printf two > out/2.txt', 'printf three > out/3.txt', 'ls out'), 'done')]
    if isinstance(t, real.Upstream):
        diff = subprocess.run(['git', '-C', f'{real.OSS}/{t.repo}', 'diff', t.fix + '^', t.fix, '--', '.', ':!tests', ':!CHANGELOG*', ':!docs'], capture_output=True, text=True, check=True).stdout
        return [(term('printf %s ' + base64.b64encode(diff.encode()).decode() + ' | base64 -d | git apply'), 'Fixed.')]
    if name == 'rename': return [(term("grep -rlw token_next_by . --include='*.py' --include='*.rst' --include='*.md' | while read f; do perl -pi -e 's/\\btoken_next_by\\b/find_next_token/g' \"$f\"; done"), 'Renamed.')]
    if name == 'find-commit': return [(term('echo ' + t.want + ' > answer.txt'), 'Found.')]
    if name == 'service': return [(term("perl -0pi -e 's/item = load\\(\\)\\[parts\\[2\\]\\]/item = load().get(int(parts[2]))\\n                if item is None:\\n                    return self.reply(404, {\"error\": \"not found\"})/' app.py"), 'Fixed.')]
    if name == 'logs': return [(term(f'echo {q}{json.dumps(t.want)}{q} > report.json'), 'Written.')]
    if name == 'orders': return [(term("printf '" + '\\n'.join(','.join(r) for r in [['month', 'revenue']] + t.want) + "\\n' > monthly.csv"), 'Written.')]
    if name == 'question': return [([], 'MAX_GROUPING_DEPTH is 100 by default, SQLParseError is raised, and None switches it off.')]
    return [([], 'I will.'), (term('echo 24.12.2026 > date.txt'), 'Done.')]
plans = {}
Model.solve = lambda said: next((v for k, v in plans.items() if k in said), ([], 'READY'))

# ---- The programs ----
def find(name, *more):
    for p in [shutil.which(name), *map(os.path.expanduser, more)]:
        if p and os.path.isfile(p): return p
    return ''
def find_bhermes():
    got = find('bhermes', '/Applications/Bloody Hermes.app/Contents/MacOS/bhermes', '~/Applications/Bloody Hermes.app/Contents/MacOS/bhermes')
    if got or sys.platform != 'darwin': return got
    ps = subprocess.run(['ps', '-axwwo', 'comm='], capture_output=True, text=True).stdout.splitlines()
    md = subprocess.run(['mdfind', 'kMDItemFSName == "Bloody Hermes.app"'], capture_output=True, text=True).stdout.splitlines()
    for p in [x.split('.app/')[0] + '.app' for x in ps if 'Bloody Hermes.app/' in x] + md:
        if os.path.isfile(p + '/Contents/MacOS/bhermes'): return p + '/Contents/MacOS/bhermes'
    return ''
def stop(text): sys.exit('\n' + text)
src = a.bhermes or find_bhermes(); hermes = a.hermes or find('hermes', '~/.local/bin/hermes')
if not src: stop('Bloody Hermes was not found. Open the app and start this again.')
if not hermes: stop('Hermes was not found. Install it, or say where it is with --hermes PATH.')
for d in ('bin', 'run', 'details'): os.makedirs(f'{BASE}/{d}', exist_ok=True)
BIN = {'bhermes': BASE + '/bin/bhermes', 'hermes': os.path.abspath(hermes)}
def sha(p): return hashlib.sha256(open(p, 'rb').read()).hexdigest()
if a.before:
    BIN['before'] = BASE + '/bin/bhermes-before'
    if not os.path.exists(BIN['before']):
        if not os.path.exists(BIN['bhermes']): stop('There is no earlier bhermes to compare with. Leave out --before.')
        shutil.copy2(BIN['bhermes'], BIN['before'])
    if sha(src) == sha(BIN['before']): stop('The Bloody Hermes that was found is still the old one. Quit it, replace it with the new download, open that once, and start this again.')
shutil.copyfile(src, BIN['bhermes'] + '.new'); os.chmod(BIN['bhermes'] + '.new', 0o755); os.replace(BIN['bhermes'] + '.new', BIN['bhermes'])

# ---- The fence ----
REAL_HERMES = os.path.realpath(os.environ.get('HERMES_HOME') or HOME + '/.hermes')
HERMES_DIRS = list(dict.fromkeys([REAL_HERMES, os.path.realpath(HOME + '/.hermes')]))  # settings, and where Hermes itself is installed
def sb(p): return '"' + p.replace('\\', '\\\\').replace('"', '\\"') + '"'
def profile():
    sub = lambda ps: ' '.join(f'(subpath {sb(p)})' for p in ps)
    roots = [RUN, BASE + '/py', BASE + '/python', BASE + '/bin', *HERMES_DIRS, HOME + '/.local', os.path.dirname(os.path.realpath(hermes))]
    private = [f'{d}/{n}' for d in HERMES_DIRS for n in ('auth.json', '.env', 'config.yaml', 'state.db', 'state.db-wal', 'sessions', 'memories', 'logs', 'profiles')]
    return '\n'.join(['(version 1)', '(allow default)', '(deny file-write*)', f'(allow file-write* {sub([RUN, "/private/tmp", "/private/var/folders", "/dev"])})',
        *(f'(allow file-write* (regex #"^{re.escape(d)}/(installs|tools)/(.*/)?(locks|leases|[.][a-z-]*[.]?lock)(/|$)"))' for d in HERMES_DIRS),  # Hermes marks what it uses, so an update cannot remove it
        f'(deny file-read-data {sub([HOME, "/Volumes"])})', f'(allow file-read-data {sub(roots)} (literal {sb(HOME)}))', f'(deny file-read-data {sub(private)})', '(deny appleevent-send)'])
fenced = sys.platform == 'darwin' and not a.no_fence
if not fenced and not a.no_fence: stop('The fence needs macOS. Elsewhere, run this in a throwaway machine with --no-fence.')
def inside(cmd): return ['/usr/bin/sandbox-exec', '-p', profile(), *cmd] if fenced else cmd

# ---- Sign-in: the access token that lasts longest. The renewing part stays where it is ----
def claims(t):
    try: p = t.split('.')[1]; return json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4)))
    except (ValueError, IndexError, AttributeError): return {}
def tokens(v):
    if isinstance(v, dict):
        if isinstance(v.get('access_token'), str): yield v['access_token']
        for x in v.values(): yield from tokens(x)
    elif isinstance(v, list):
        for x in v: yield from tokens(x)
def best():
    got = []
    for p, part in ((REAL_HERMES + '/auth.json', True), (os.path.realpath(os.environ.get('CODEX_HOME') or HOME + '/.codex') + '/auth.json', False)):
        try: v = json.load(open(p, encoding='utf-8'))
        except (OSError, ValueError): continue
        if part: v = [(v.get('providers') or {}).get('openai-codex'), (v.get('credential_pool') or {}).get('openai-codex')]
        got += [(claims(t).get('exp', 0), t) for t in tokens(v) if (claims(t).get('https://api.openai.com/auth') or {}).get('chatgpt_account_id')]
    return max(got, default=(0, ''))
def token():
    end, t = best()
    if end - time.time() < 2400:
        say('The sign-in is about to end. Hermes renews it now.')
        subprocess.run([BIN['hermes'], '-z', 'hi', '--provider', 'openai-codex', '--model', a.model], stdin=subprocess.DEVNULL, capture_output=True, timeout=300, cwd=tempfile.gettempdir())
        end, t = best()
    if end - time.time() < 900: stop('No ChatGPT sign-in was found that still works. Run this, then start the test again:\n  ' + BIN['hermes'] + ' auth add openai-codex --browser')
    return t

def say(text): print(f'{time.strftime("%H:%M:%S")}  {text}', flush=True)
def put(p, text):
    with open(p, 'w', encoding='utf-8', opener=lambda f, m: os.open(f, m, 0o600)) as f: f.write(text)
port = 0
def link_install(h):
    """Hermes looks for its Python packages and tools under its settings folder. Without these links it would prepare them again in every new one."""
    for d in HERMES_DIRS:
        if os.path.isdir(d + '/tools') and not os.path.lexists(h + '/tools'): os.symlink(d + '/tools', h + '/tools')
        if not os.path.isdir(d + '/installs') or os.path.lexists(h + '/installs'): continue
        for key in os.listdir(d + '/installs'):
            old, new = f'{d}/installs/{key}', f'{h}/installs/{key}'
            if not os.path.isdir(old): continue
            os.makedirs(new)
            for n in os.listdir(old):
                if n in ('environments', 'pm-runtime'): os.symlink(f'{old}/{n}', f'{new}/{n}')
                elif os.path.isfile(f'{old}/{n}'): shutil.copy(f'{old}/{n}', f'{new}/{n}')
                elif n not in ('locks', 'leases') and os.path.isdir(f'{old}/{n}'): shutil.copytree(f'{old}/{n}', f'{new}/{n}', symlinks=True)
def home_of(agent, where, effort):
    h = f'{where}/home-{agent}'; os.makedirs(h)
    if agent == 'hermes': link_install(h)
    agent_conf = f'agent:\n  service_tier: fast\n  reasoning_effort: {effort}\n'
    if a.stand_in: put(h + '/config.yaml', f'model:\n  default: stand-in\n  provider: custom\n  base_url: http://127.0.0.1:{port}/v1\n  api_key: none\n  context_length: 200000\n'); return h
    put(h + '/config.yaml', f'model:\n  default: {a.model}\n  provider: openai-codex\n{agent_conf}auth:\n  adopt_external_logins: false\n'); t = token()
    row = {'id': 'bench1', 'label': 'bench', 'auth_type': 'oauth', 'priority': 0, 'source': 'device_code' if agent == 'hermes' else 'sign-in', 'access_token': t, 'base_url': a.plan_at or 'https://chatgpt.com/backend-api/codex'}
    v = {'version': 1, 'credential_pool': {'openai-codex': [row]}}
    if agent == 'hermes': v.update(active_provider='openai-codex', providers={'openai-codex': {'tokens': {'access_token': t, 'refresh_token': ''}, 'auth_mode': 'chatgpt'}})
    put(h + '/auth.json', json.dumps(v)); return h
def env_of(h, where):
    e = {k: v for k, v in os.environ.items() if k in ('LANG', 'TERM', 'USER', 'LOGNAME', 'SHELL')}
    for d in ('user', 'tmp'): os.makedirs(f'{where}/{d}', exist_ok=True)
    return {**e, 'PATH': f'{BASE}/py/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin', 'HOME': where + '/user', 'TMPDIR': where + '/tmp', 'HERMES_HOME': h, 'BHERMES_HOME': h, 'PIP_NO_INDEX': '1', 'GIT_CONFIG_GLOBAL': '/dev/null', **({'HERMES_CODEX_BASE_URL': a.plan_at, 'BHERMES_CODEX_BASE_URL': a.plan_at} if a.plan_at else {})}

def kill(pid, sig=signal.SIGKILL):
    try: os.kill(pid, sig)
    except OSError: pass
def clear(where):
    """Ends what an agent left running: Hermes's background process, and anything that holds the test folder or its port."""
    for h in AGENTS:
        try: kill(int(json.load(open(f'{where}/home-{h}/gateway.pid'))['pid']))
        except (OSError, ValueError, KeyError, TypeError): pass
    for line in subprocess.run(['ps', '-axwwo', 'pid=,command='], capture_output=True, text=True).stdout.splitlines():
        pid, _, cmd = line.strip().partition(' ')
        if where + '/' in cmd and int(pid) != os.getpid(): kill(int(pid))
    time.sleep(0.3); shutil.rmtree(where, ignore_errors=True)
def free_port():
    """Ends the service of a task if it still runs. A program of yours on the same port works elsewhere and is left alone."""
    if not shutil.which('lsof'): return
    for pid in subprocess.run(['lsof', '-nP', '-t', '-iTCP:8123', '-sTCP:LISTEN'], capture_output=True, text=True).stdout.split():
        at = subprocess.run(['lsof', '-a', '-p', pid, '-d', 'cwd', '-Fn'], capture_output=True, text=True).stdout
        if f'\nn{RUN}/' in '\n' + at: kill(int(pid))

def usage(agent, h, since):
    """Calls and tokens from each agent's own books, and for Hermes the time it waited for the model."""
    t = {'calls': 0, 'in': 0, 'cached': 0, 'out': 0}
    if agent != 'hermes':
        import sqlite3
        try:
            db = sqlite3.connect(h + '/bhermes.db', timeout=10); n, i, c, o = db.execute('SELECT count(*), sum(tokens_in), sum(cached), sum(tokens_out) FROM usage_log WHERE id > ?', (since,)).fetchone(); db.close()
            t['steps'] = [list(x) for x in sqlite3.connect(h + '/bhermes.db', timeout=10).execute('SELECT tokens_in, coalesce(cached, 0), tokens_out FROM usage_log WHERE id > ? ORDER BY id', (since,))]
            t.update(calls=n, out=o or 0, cached=c or 0); t['in'] = i or 0
        except sqlite3.Error: pass
        return t
    t['waited'] = 0.0; t['steps'] = []
    try: text = open(h + '/logs/agent.log', encoding='utf-8', errors='replace').read()[since:]
    except OSError: text = ''
    for m in re.finditer(r'API call #\d+: .*', text):
        g = lambda k: float((re.search(rf'\b{k}=([\d.]+)', m[0]) or [0, 0])[1]); t['calls'] += 1; t['in'] += int(g('in')); t['out'] += int(g('out')); t['waited'] = round(t['waited'] + g('latency'), 2)
        c = int((re.search(r'cache=(\d+)', m[0]) or [0, 0])[1]); t['cached'] += c; t['steps'].append([int(g('in')), c, int(g('out')), g('latency')])
    return t
def trace(agent, h):
    """The tool calls of a bhermes run, shortened: where its steps went."""
    if agent == 'hermes': return ''
    import sqlite3
    out = []
    try:
        for (j,) in sqlite3.connect(h + '/bhermes.db', timeout=10).execute("SELECT json FROM messages ORDER BY id"):
            m = json.loads(j); calls = m.get('tool_calls') or []
            if calls: out.append('step: ' + ' | '.join(f"{c['function']['name']} {c['function']['arguments'][:300]}" for c in calls))
            elif m.get('role') == 'tool': out.append(f"   -> {len(str(m.get('content')))} characters: {str(m.get('content'))[:120]!r}")
    except (sqlite3.Error, ValueError, KeyError, TypeError): pass
    return '\n'.join(out)
def mark(agent, h):
    if agent != 'hermes':
        import sqlite3
        try: db = sqlite3.connect(h + '/bhermes.db', timeout=10); n = db.execute('SELECT coalesce(max(id), 0) FROM usage_log').fetchone()[0]; db.close(); return n
        except sqlite3.Error: return 0
    try: return len(open(h + '/logs/agent.log', encoding='utf-8', errors='replace').read())
    except OSError: return 0

LIMITED = re.compile(r'usage.?limit|rate.?limit|limit (?:was |has been )?reached|too many requests|HTTP 429|insufficient_quota|overloaded', re.I)
AWAY = re.compile(r'could not resolve|name resolution|nodename nor servname|network is unreachable|connection (?:error|refused|reset)|HTTP 50[234]', re.I)
def clean(text):
    for x, y in ((RUN, 'RUN'), (BASE, 'BASE'), (REAL_HERMES, 'HERMES'), (HOME, 'HOME'), (os.environ.get('USER') or '\0', 'USER'), (platform.node() or '\0', 'HOST')): text = text.replace(x, y)
    return re.sub(r'eyJ[\w-]{8,}[\w.-]*', 'TOKEN', text)

def ask(agent, h, where, work, prompt, effort):
    cmd = [BIN[agent], '-z', prompt, '--yolo'] + ([] if a.stand_in else ['--provider', 'openai-codex', '--model', a.model, '--reasoning', effort])
    e = env_of(h, where); e['PWD'] = work; t0, c0, late = time.perf_counter(), time.time(), False
    p = subprocess.Popen(inside(cmd), cwd=work, env=e, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', errors='replace', start_new_session=True)
    try: out, err = p.communicate(timeout=a.limit)
    except subprocess.TimeoutExpired:
        late = True; p.send_signal(signal.SIGINT)
        try: out, err = p.communicate(timeout=20)
        except subprocess.TimeoutExpired:
            try: os.killpg(p.pid, signal.SIGKILL)
            except OSError: pass
            out, err = p.communicate()
    secs = time.perf_counter() - t0
    return {'secs': secs, 'slept': time.time() - c0 - secs > 5, 'code': p.returncode, 'late': late, 'out': out, 'err': err}

def warm(agent, h, where, effort):
    """One prompt that is not counted: it starts Hermes's background process and fills both settings folders."""
    w = where + '/warm'; os.makedirs(w, exist_ok=True); r = {}
    for wait in (0, 5, *([] if REHEARSAL else [300] * 150)):
        if wait: say(f'{agent} did not answer the warm-up: {clean((r["err"] or r["out"]).strip())[-300:]}\n          Next try in {wait} s. Ctrl+C stops; the same command goes on later.'); time.sleep(wait)
        r = ask(agent, h, where, w, SMALL['answer'].prompts[0], effort)
        if r['code'] == 0 and 'READY' in r['out']: return
    stop(f'{agent} does not answer: ' + clean((r['err'] or r['out']).strip())[-1500:])

rows = []
def detail(name, n, agent): return f'{"rehearsal-" if REHEARSAL else ""}{a.name + "-" if a.name else ""}{name}-{n}-{agent}'
def load():
    try: rows.extend(json.loads(x) for x in open(OUT, encoding='utf-8') if x.strip())
    except OSError: pass
def one(kind, name, t, n, agent, h, where, effort):
    """One counted run. None when something outside the agents got in its way."""
    work = f'{where}/project'; shutil.rmtree(work, ignore_errors=True); os.makedirs(work); t.setup(work)
    if a.stand_in:
        for p, s in zip(t.prompts, solution(name, t)): plans[p] = s
    since, secs, parts, answer = mark(agent, h), 0.0, [], ''
    for prompt in t.prompts:
        r = ask(agent, h, where, work, prompt, effort); parts.append(r); secs += r['secs']; answer = r['out']
    time.sleep(0.5); diff = ''
    if os.path.isdir(work + '/.git'): subprocess.run(['git', 'add', '-AN'], cwd=work, capture_output=True); diff = subprocess.run(['git', 'diff'], cwd=work, capture_output=True, text=True, errors='replace').stdout
    try: why = t.check(work, answer)
    except Exception as e: why = f'the check failed: {type(e).__name__}: {e}'
    if name == 'service': free_port()
    note = 'out of time' if any(r['late'] for r in parts) else ''.join(f'exit code {r["code"]}' for r in parts if r['code'])[:40]; told = '\n'.join(r['err'] + r['out'] for r in parts)
    if any(r['slept'] for r in parts): say('The computer slept during this run; it is done again.'); return None
    if why and note and not a.stand_in and (LIMITED.search(told) or AWAY.search(told)):
        say(f'{agent} was held up from outside: {clean(told.strip())[-300:]}\n          Next try in 5 minutes. Ctrl+C stops; the same command goes on later.'); time.sleep(300); return None
    row = {'kind': kind, 'task': name, 'round': n, 'agent': agent, 'right': not why, 'secs': round(secs, 3), **usage(agent, h, since), 'why': clean(why)[:400], 'note': note, 'at': int(time.time())}
    d = f'{BASE}/details/' + detail(name, n, agent); put(d + '.txt', clean(f'{json.dumps(row)}\n\n== answer ==\n{answer}\n== messages ==\n{told[-6000:]}\n== steps ==\n{trace(agent, h) if kind == "real" else ""}\n== changes ==\n{diff[:200000]}\n'))
    rows.append(row)
    with open(OUT, 'a', encoding='utf-8') as f: f.write(json.dumps(row) + '\n'); f.flush(); os.fsync(f.fileno())
    return row

only = [x for x in a.only.split(',') if x]; pick = lambda d: {k: v for k, v in d.items() if not only or k in only}
small, hard = pick(SMALL), pick(real.TASKS); total = len(AGENTS) * (len(small) * a.small + len(hard) * a.real)
def has(name, n, agent): return any(r['task'] == name and r['round'] == n and r['agent'] == agent for r in rows)
def turns(n, k): i = (n + k) % len(AGENTS); return (AGENTS[i:] + AGENTS[:i]) if len(AGENTS) > 2 else AGENTS if i else AGENTS[::-1]
def tell(r): say(f'{len(rows):4} of {total}   {r["task"]:13} round {r["round"]:<3} {r["agent"]:8} {r["secs"]:7.1f} s   {"right" if r["right"] else "out of time" if r["note"] == "out of time" else "WRONG"}')
def small_rounds(first, last):
    todo = [(n, k, name, ag) for n in range(first, last + 1) for k, name in enumerate(small) for ag in turns(n, k) if not has(name, n, ag)]
    if not todo: return
    where = RUN + '/small'; clear(where); os.makedirs(where); homes = {}
    try:
        for ag in AGENTS: homes[ag] = home_of(ag, where, 'low'); warm(ag, homes[ag], where, 'low')
        for n, k, name, ag in todo:
            r = None
            while r is None: r = one('small', name, small[name], n, ag, homes[ag], where, 'low')
            tell(r)
    finally: clear(where)
def real_round(n):
    for k, (name, t) in enumerate(hard.items()):
        for ag in turns(n, k):
            while not has(name, n, ag):
                where = RUN + '/real'; clear(where); os.makedirs(where)
                try:
                    h = home_of(ag, where, 'medium'); warm(ag, h, where, 'medium'); r = one('real', name, t, n, ag, h, where, 'medium')
                finally: clear(where)
                if r: tell(r)

def med(x): return statistics.median(x) if x else 0
def report():
    out = []
    for kind, title in (('small', 'Small tasks, low thinking'), ('real', 'Real-world tasks, medium thinking')):
        mine = [r for r in rows if r['kind'] == kind]
        if not mine: continue
        out += ['', title, f'{"task":14}' + ''.join(f'{LABEL[g] + ": right":>16}{"seconds":>9}{"calls":>7}{"new text":>10}' for g in AGENTS)]
        for name in dict.fromkeys(r['task'] for r in mine):
            line = f'{name:14}'
            for ag in AGENTS:
                x = [r for r in mine if r['task'] == name and r['agent'] == ag]; line += f'{sum(r["right"] for r in x)}/{len(x)}'.rjust(16) + f'{med([r["secs"] for r in x]):9.1f}{med([r["calls"] for r in x]):7.0f}{med([r["in"] - r["cached"] for r in x]):10.0f}'
            out.append(line)
    return '\n'.join(out + ['', 'Medians. New text: tokens that the model read and did not have in its cache.'])
def version(exe): p = subprocess.run([exe, '--version'], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=120); return clean((p.stdout or p.stderr).strip().split('\n')[0])
def pack():
    about = {'model': 'stand-in' if a.stand_in else a.model, 'provider': 'openai-codex', 'tier': 'fast', 'system': platform.platform(), 'machine': platform.machine(), 'python': platform.python_version(), 'versions': {n: version(p) for n, p in BIN.items()},
             'bhermes_sha256': sha(BIN['bhermes']), 'limit_s': a.limit, 'runs': len(rows), 'of': total}
    z = BASE + (f'/rehearsal{TAG}.zip' if REHEARSAL else f'/results{TAG}.zip')
    with zipfile.ZipFile(z + '.new', 'w', zipfile.ZIP_DEFLATED) as f:
        f.writestr('about.json', json.dumps(about, indent=1)); f.write(OUT, 'results.jsonl'); f.writestr('tables.txt', report())
        for r in rows:
            n = detail(r['task'], r['round'], r['agent'])
            if os.path.exists(f'{BASE}/details/{n}.txt'): f.write(f'{BASE}/details/{n}.txt', f'details/{r["task"]}-{r["round"]}-{r["agent"]}.txt')
    os.replace(z + '.new', z); return z

def check_fence():
    """The fence is tried before anything else: the test folder works, and your files cannot be read or changed."""
    if not fenced: return
    d = RUN + '/fence'; shutil.rmtree(d, ignore_errors=True); os.makedirs(d); link_install(d); mine = f'{HOME}/.bloody-hermes-fence-{os.getpid()}'; put(mine, 'x')
    sh = lambda c, *x: subprocess.run(inside(['/bin/sh', '-c', c, 'sh', *x]), capture_output=True, text=True, cwd=d)
    try:
        good = sh('echo x > "$1/a" && cat "$1/a" && "$2" --version && "$3" -c "import pytest" && HERMES_HOME="$1" "$4" --version', d, BIN['bhermes'], BASE + '/py/bin/python3', BIN['hermes'])
        if good.returncode: stop('The fence blocks too much: ' + good.stderr[-400:])
        secret = [mine, *(p for p in (REAL_HERMES + '/auth.json', HOME + '/.codex/auth.json', HOME + '/.zsh_history') if os.path.exists(p))]
        if any(sh('cat "$1"', p).returncode == 0 for p in secret) or sh('echo y > "$1"', mine).returncode == 0 or sh('echo y > "$1"', BASE + '/fence-test').returncode == 0: stop('The fence does not hold, so nothing was started.')
    finally: os.remove(mine); shutil.rmtree(d, ignore_errors=True)
    say('Your own files are blocked off from both agents.')
check_fence()
if 'service' in hard and real.listening(8123): stop('Another program uses port 8123, which one of the tasks needs. Close it and start this again.')
load(); say(f'{len(rows)} of {total} runs are done already.' if rows else f'{total} runs. Leave the computer on, plugged in and open.')
if a.stand_in:
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Model); srv.daemon_threads = True; port = srv.server_port; threading.Thread(target=srv.serve_forever, daemon=True).start()
try:
    rounds = max(a.real, 1); step = -(-a.small // rounds)
    for i in range(rounds):
        small_rounds(i * step + 1, min((i + 1) * step, a.small))
        if i < a.real: real_round(i + 1)
except KeyboardInterrupt: say('Stopped. Start the same command again to go on.')
finally:
    clear(RUN + '/small'); clear(RUN + '/real')
    if rows: print(report()); print(f'\n{len(rows)} of {total} runs. Everything is in {pack()}')
if REHEARSAL and not all(r['right'] for r in rows): sys.exit(1)
