#!/usr/bin/env python3
"""bhermes against Hermes with a real hosted model, on your own computer and your own plan.

  python3 live.py                         GPT-6.2 Sol in fast mode through your ChatGPT plan, 3 rounds
  python3 live.py --rounds 5 --bhermes PATH --hermes PATH

Both have to be signed in first. Fast mode is switched on in both for the time of the test and then put back.
Part 1 is the agents' own share: the same tasks with a stand-in for the model on this computer that answers at once,
in settings folders of its own. Part 2 is the real model: every round runs every task once with each agent, in turns,
in a fresh folder, with the same model, thinking and words. A check that the agents do not see looks at each result.
Part 2 uses your plan: 8 prompts a round."""
import argparse, http.server, json, os, platform, shutil, statistics, subprocess, sys, tempfile, threading, time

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

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('--bhermes', default=find_bhermes())
ap.add_argument('--hermes', default=find('hermes', '~/.local/bin/hermes'))
ap.add_argument('--provider', default='openai-codex'); ap.add_argument('--model', default='gpt-6.2-sol')
ap.add_argument('--reasoning', default='low'); ap.add_argument('--tier', default='fast', help='speed for both; "" leaves the settings alone')
ap.add_argument('--rounds', type=int, default=3); ap.add_argument('--limit', type=int, default=300, help='seconds for one prompt')
ap.add_argument('--own', type=int, default=5, help='rounds with the stand-in model; 0 leaves them out'); ap.add_argument('--no-real', action='store_true', help='only the stand-in')
ap.add_argument('--out', default='live-results.jsonl')
a = ap.parse_args()
agents = {'bhermes': os.path.abspath(a.bhermes) if a.bhermes else '', 'hermes': os.path.abspath(a.hermes) if a.hermes else ''}
for name, p in agents.items():
    if not os.path.isfile(p): sys.exit(f'{name} was not found. Say where it is: --{name} PATH')

def write(d, files):
    for n, t in files.items():
        p = os.path.join(d, n); os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8', newline='\n') as f: f.write(t)
def read(d, n):
    try:
        with open(os.path.join(d, n), encoding='utf-8') as f: return f.read()
    except OSError: return ''

SALES = {f'sales/{m}.csv': 'item,amount\n' + ''.join(f'{i},{k * (i + 3)}\n' for i in range(20)) for k, m in enumerate(('jan', 'feb', 'mar'), 1)}
TOTAL = str(sum(k * (i + 3) for k in (1, 2, 3) for i in range(20)))
BUG = {'prices.py': 'def total(items):\n    """Sum of price times count; a missing count means one."""\n    return sum(i["price"] * i.get("count", 0) for i in items)\n', 'README.md': 'Prices.\n'}
def fixed(d, _):
    p = subprocess.run([sys.executable, '-c', 'import prices; assert prices.total([{"price": 3}, {"price": 2, "count": 4}]) == 11'], cwd=d, capture_output=True)
    return p.returncode == 0
TASKS = {
    'answer': ({}, 'Reply with the single word READY and nothing else.', lambda d, o: 'READY' in o),
    'read': (SALES, 'Add up the amount column of every file in the folder sales. Answer with the total only.', lambda d, o: TOTAL in o.replace(',', '')),
    'fix': (BUG, 'prices.py treats a missing count as zero, against its own description. Fix it and run it once to see that it works.', fixed),
    'commands': ({}, 'With one terminal command each, and not in one go: create the folder out, write the word one into out/1.txt, two into out/2.txt and three into out/3.txt, then list the folder. Then say done.',
                 lambda d, o: [read(d, f'out/{n}.txt').strip() for n in (1, 2, 3)] == ['one', 'two', 'three']),
}

# The stand-in: what a model would do for each task, step by step.
LS = ['mkdir -p out', 'printf one > out/1.txt', 'printf two > out/2.txt', 'printf three > out/3.txt', 'ls out']
STEPS = {
    'answer': ([], 'READY'),
    'read': ([[('read_file', {'path': f})] for f in SALES], TOTAL),
    'fix': ([[('read_file', {'path': 'prices.py'})], [('patch', {'path': 'prices.py', 'old_string': '"count", 0', 'new_string': '"count", 1'})], [('terminal', {'command': f'"{sys.executable}" -c "import prices"'})]], 'Fixed.'),
    'commands': ([[('terminal', {'command': c})] for c in LS], 'done'),
}
def words(c): return c if isinstance(c, str) else ''.join(x.get('text') or '' for x in c or [] if isinstance(x, dict))
class Model(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'; wbufsize = -1; disable_nagle_algorithm = True   # or the network waits 40 ms in each step
    def log_message(self, *_): pass
    def say(self, body, kind='application/json'):
        b = body.encode(); self.send_response(200); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); self.wfile.flush()
    def do_GET(self): self.say(json.dumps({'object': 'list', 'data': [{'id': 'stand-in', 'object': 'model', 'context_length': 200000}]}))
    def do_POST(self):
        j = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}'); ms = j.get('messages') or []; final, calls = 'A title', None
        at = max((i for i, m in enumerate(ms) if m.get('role') == 'user'), default=-1)
        if at >= 0 and j.get('tools'):
            said = words(ms[at].get('content')); step = sum(m.get('role') == 'assistant' for m in ms[at + 1:])
            got = Model.solve(said)
            if got:
                    steps, final = got
                    if step < len(steps): calls = [{'index': i, 'id': f'call_{step}_{i}', 'type': 'function', 'function': {'name': n, 'arguments': json.dumps(a_)}} for i, (n, a_) in enumerate(steps[step])]
        msg = {'role': 'assistant', 'content': None, 'tool_calls': calls} if calls else {'role': 'assistant', 'content': final}; why = 'tool_calls' if calls else 'stop'
        base = {'id': 'c1', 'created': 1, 'model': 'stand-in'}; use = {'prompt_tokens': 1000, 'completion_tokens': 20, 'total_tokens': 1020}
        if not j.get('stream'): return self.say(json.dumps({**base, 'object': 'chat.completion', 'choices': [{'index': 0, 'message': msg, 'finish_reason': why}], 'usage': use}))
        ev = [{'choices': [{'index': 0, 'delta': msg, 'finish_reason': None}]}, {'choices': [{'index': 0, 'delta': {}, 'finish_reason': why}]}, {'choices': [], 'usage': use}]
        self.say(''.join('data: ' + json.dumps({**base, 'object': 'chat.completion.chunk', **e}) + '\n\n' for e in ev) + 'data: [DONE]\n\n', 'text/event-stream')
Model.solve = lambda said: next((STEPS[t] for t, (_, prompt, _) in TASKS.items() if prompt in said), None)

def setting(exe, *what):
    p = subprocess.run([exe, 'config', *what], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=120)
    return p.stdout.strip().strip('"\'') if p.returncode == 0 else None
KEY = 'agent.service_tier'; before = {}
def fast_on():
    for name, exe in agents.items():
        was = setting(exe, 'get', KEY) or ''
        if a.tier in was.split(): continue
        before[name] = was
        if setting(exe, 'set', KEY, a.tier) is None or a.tier not in (setting(exe, 'get', KEY) or '').split(): sys.exit(f'{name} did not take the speed {a.tier}. Run: {name} config set {KEY} {a.tier}')
def fast_back():
    for name, was in before.items():
        if (setting(agents[name], 'set', KEY, was) if was else setting(agents[name], 'unset', KEY)) is None: print(f'Could not put the speed of {name} back. It was "{was}": {name} config set {KEY} "{was}"')

def version(exe):
    p = subprocess.run([exe, '--version'], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=120); return (p.stdout or p.stderr).strip().split('\n')[0]
def run(name, task, own=None):
    files, prompt, check = TASKS[task]; d = tempfile.mkdtemp(prefix='live-'); write(d, files)
    cmd = [agents[name], '-z', prompt, '--yolo', '--provider', a.provider, '--model', a.model, '--reasoning', a.reasoning]
    if own: cmd = [agents[name], '-z', prompt, '--yolo']
    t0 = time.perf_counter(); late = False
    try: p = subprocess.run(cmd, cwd=d, env=own, stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=a.limit); out, err, code = p.stdout, p.stderr, p.returncode
    except subprocess.TimeoutExpired: out, err, code, late = '', '', None, True
    secs = time.perf_counter() - t0; good = not late and code == 0 and bool(check(d, out)); shutil.rmtree(d, ignore_errors=True)
    if code not in (0, None): print(f'    {name} ended with code {code}: {(err or out).strip()[-300:]}')
    return {'agent': name, 'task': task, 'secs': round(secs, 3), 'right': good, 'late': late, 'code': code}

info = {'about': {'model': a.model, 'provider': a.provider, 'reasoning': a.reasoning, 'tier': a.tier, 'system': platform.platform(), 'versions': {n: version(p) for n, p in agents.items()}}}
print(json.dumps(info['about'], indent=1)); rows = []
def rounds(part, n, own):
    for i in range(n):
        for k, task in enumerate(TASKS):
            for name in (list(agents) if (i + k) % 2 == 0 else list(agents)[::-1]):
                r = {'part': part, 'round': i + 1, **run(name, task, own.get(name))}; rows.append(r)
                print(f"  round {i + 1}  {task:9} {name:8} {r['secs']:8.2f} s  {'right' if r['right'] else 'out of time' if r['late'] else 'WRONG'}", flush=True)
def warm(own, hint):
    for n in agents:
        if not run(n, 'answer', own.get(n))['right']: sys.exit(f'{n} did not answer. Try: {hint.format(n=n)}')
def own_share():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Model); srv.daemon_threads = True; threading.Thread(target=srv.serve_forever, daemon=True).start()
    top = tempfile.mkdtemp(prefix='live-home-'); own = {}
    for n, var in (('bhermes', 'BHERMES_HOME'), ('hermes', 'HERMES_HOME')):
        home = os.path.join(top, n); write(home, {'config.yaml': f'model:\n  default: stand-in\n  provider: custom\n  base_url: http://127.0.0.1:{srv.server_port}/v1\n  api_key: none\n  context_length: 200000\ngateway:\n  unmanaged_idle_exit_seconds: 60\n'}); own[n] = {**os.environ, var: home}
    try:
        print('\nPart 1: a stand-in model that answers at once. All the time is the agent\'s own.'); warm(own, '{n} --version'); rounds('own', a.own, own)
    finally:
        srv.shutdown(); shutil.rmtree(top, ignore_errors=True)
def save():
    with open(a.out, 'w', encoding='utf-8') as f: f.write(''.join(json.dumps(r) + '\n' for r in [info, *rows]))
def table(part, title, digits):
    print(f"\n{title}\n{'task':10}{'bhermes':>16}{'hermes':>16}   median seconds (right answers)")
    for task in TASKS:
        cell = []
        for n in agents:
            mine = [r for r in rows if r['part'] == part and r['task'] == task and r['agent'] == n]
            cell.append(f"{statistics.median(r['secs'] for r in mine):.{digits}f} ({sum(r['right'] for r in mine)}/{len(mine)})" if mine else '-')
        print(f'{task:10}{cell[0]:>16}{cell[1]:>16}')

try:
    if a.own: own_share(); save()
    if not a.no_real:
        if a.tier: fast_on()
        print(f'\nPart 2: {a.model} on your plan. One prompt each to warm up, which is not counted.')
        warm({}, '{n} -z "hello" --provider ' + f'{a.provider} --model {a.model}'); rounds('real', a.rounds, {})
finally:
    fast_back(); save()
if a.own: table('own', "The agent's own share, with a stand-in model that answers at once", 2)
if not a.no_real: table('real', f'The whole time, with {a.model}', 1)
print(f'\nThe real model takes most of the time and its speed changes from minute to minute, so small differences in the second table mean nothing. All runs are in {os.path.abspath(a.out)}.')
