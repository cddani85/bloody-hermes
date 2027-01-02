#!/usr/bin/env python3
"""bhermes against Hermes with a real hosted model, on your own computer and your own plan.

  python bench/live.py                         GPT-6.2 Sol in fast mode through your ChatGPT plan, 3 rounds
  python bench/live.py --rounds 5 --bhermes PATH --hermes PATH

Both have to be signed in first, and both need fast mode in their settings:
  bhermes config set agent.service_tier fast     hermes config set agent.service_tier fast
Every round runs every task once with each agent, in turns, in a fresh folder, with the same model, thinking and
words. A check that the agents do not see looks at each result. This uses your plan: 8 prompts a round."""
import argparse, json, os, platform, shutil, statistics, subprocess, sys, tempfile, time

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('--bhermes', default=shutil.which('bhermes') or '')
ap.add_argument('--hermes', default=shutil.which('hermes') or '')
ap.add_argument('--provider', default='openai-codex'); ap.add_argument('--model', default='gpt-6.2-sol')
ap.add_argument('--reasoning', default='low'); ap.add_argument('--tier', default='fast', help='what both settings must say; "" for no check')
ap.add_argument('--rounds', type=int, default=3); ap.add_argument('--limit', type=int, default=300, help='seconds for one prompt')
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

def tier(exe):
    p = subprocess.run([exe, 'config', 'get', 'agent.service_tier'], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=120)
    return p.stdout.strip().strip('"\'') if p.returncode == 0 else '?'
if a.tier:
    for name, exe in agents.items():
        got = tier(exe)
        if a.tier not in got.split(): sys.exit(f'{name} is not set to {a.tier} (it says "{got}"). Run: {name} config set agent.service_tier {a.tier}')

def version(exe):
    p = subprocess.run([exe, '--version'], capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=120); return (p.stdout or p.stderr).strip().split('\n')[0]
def run(name, task):
    files, prompt, check = TASKS[task]; d = tempfile.mkdtemp(prefix='live-'); write(d, files)
    cmd = [agents[name], '-z', prompt, '--yolo', '--provider', a.provider, '--model', a.model, '--reasoning', a.reasoning]
    t0 = time.perf_counter(); late = False
    try: p = subprocess.run(cmd, cwd=d, stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=a.limit); out, err, code = p.stdout, p.stderr, p.returncode
    except subprocess.TimeoutExpired: out, err, code, late = '', '', None, True
    secs = time.perf_counter() - t0; good = not late and code == 0 and bool(check(d, out)); shutil.rmtree(d, ignore_errors=True)
    if code not in (0, None): print(f'    {name} ended with code {code}: {(err or out).strip()[-300:]}')
    return {'agent': name, 'task': task, 'secs': round(secs, 3), 'right': good, 'late': late, 'code': code}

info = {'about': {'model': a.model, 'provider': a.provider, 'reasoning': a.reasoning, 'tier': a.tier, 'system': platform.platform(), 'versions': {n: version(p) for n, p in agents.items()}}}
print(json.dumps(info['about'], indent=1)); rows = []
print('One prompt each to warm up, which is not counted.')
for n in agents:
    r = run(n, 'answer')
    if not r['right']: sys.exit(f'{n} did not answer. Try: {n} -z "hello" --provider {a.provider} --model {a.model}')
for i in range(a.rounds):
    for k, task in enumerate(TASKS):
        for n in (list(agents) if (i + k) % 2 == 0 else list(agents)[::-1]):
            r = {'round': i + 1, **run(n, task)}; rows.append(r); print(f"  round {i + 1}  {task:9} {n:8} {r['secs']:7.1f} s  {'right' if r['right'] else 'out of time' if r['late'] else 'WRONG'}", flush=True)
with open(a.out, 'w', encoding='utf-8') as f: f.write(''.join(json.dumps(r) + '\n' for r in [info, *rows]))

print(f"\n{'task':10}{'bhermes':>20}{'hermes':>20}   median seconds (right answers)")
for task in TASKS:
    cell = []
    for n in agents:
        mine = [r for r in rows if r['task'] == task and r['agent'] == n]; cell.append(f"{statistics.median(r['secs'] for r in mine):.1f} ({sum(r['right'] for r in mine)}/{len(mine)})")
    print(f'{task:10}{cell[0]:>20}{cell[1]:>20}')
print(f'\nThe model takes most of the time and its speed changes from minute to minute, so small differences mean nothing. All runs are in {a.out}.')
