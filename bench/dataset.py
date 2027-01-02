"""Writes the tasks of the thorough comparison as plain files: python3 bench/dataset.py RESULTS_FOLDER

Makes bench/dataset/ with every task (prompts, files at the start, check, right result) and every run from RESULTS_FOLDER,
the unpacked results.zip of full.py. Needs OSS, a folder with clones of boltons, humanize and sqlparse, as full.sh makes it.
"""
import inspect, json, os, re, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/dataset'; results = os.path.abspath(sys.argv[1]); sys.path[:0] = [HERE, HERE + '/real']
import tasks as real
src = open(HERE + '/full.py', encoding='utf-8').read(); box = {'real': real, 'subprocess': subprocess}
exec(src[src.index('SALES = {'):src.index('# ---- What the stand-in does')], box)  # the small tasks, as full.py defines them
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT + '/files'); rows = []
SNAP = {'rename': ('sqlparse', 'f66d12c'), 'question': ('sqlparse', 'f66d12c')}
URL = {'sqlparse': 'https://github.com/andialbrecht/sqlparse', 'humanize': 'https://github.com/python-humanize/humanize', 'boltons': 'https://github.com/mahmoud/boltons'}
lines = src.splitlines()
def small_check(name):
    i = next(k for k, l in enumerate(lines) if l.startswith(f"    '{name}': Small(")); j = i + 1
    while not re.match(r"    '|}", lines[j]): j += 1
    return '\n'.join(lines[i:j])
for kind, group in (('small', box['SMALL']), ('real', real.TASKS)):
    for name, t in group.items():
        row = {'task': name, 'kind': kind, 'thinking': 'low' if kind == 'small' else 'medium', 'prompts': t.prompts}
        with tempfile.TemporaryDirectory() as d:
            t.setup(d)
            if isinstance(t, real.Upstream) or name in SNAP:
                up = isinstance(t, real.Upstream); repo, ref = (t.repo, t.fix + '^') if up else SNAP[name]
                row['start'] = {'repository': URL[repo], 'commit': subprocess.run(['git', '-C', f'{real.OSS}/{repo}', 'rev-parse', ref], capture_output=True, text=True, check=True).stdout.strip()}
                if up: row['hidden_test'] = {'file': t.test_file, 'from_commit': subprocess.run(['git', '-C', f'{real.OSS}/{repo}', 'rev-parse', t.fix], capture_output=True, text=True, check=True).stdout.strip()}
            elif os.path.isdir(d + '/.git'):
                row['start'] = {'history': f'files/{name}.patch'}
                open(f'{OUT}/files/{name}.patch', 'w').write(subprocess.run(['git', '-C', d, 'log', '--reverse', '-p', '--format=commit %H%nDate: %ad%n%n    %s%n'], capture_output=True, text=True, check=True).stdout)
            elif os.listdir(d): shutil.copytree(d, f'{OUT}/files/{name}'); row['start'] = {'folder': f'files/{name}'}
            else: row['start'] = 'an empty folder'
        if hasattr(t, 'want'): row['right_result'] = t.want
        row['check'] = small_check(name) if kind == 'small' else inspect.getsource(type(t).check); rows.append(row)
with open(OUT + '/tasks.json', 'w', encoding='utf-8') as f: json.dump(rows, f, indent=1, ensure_ascii=False); f.write('\n')
for n in ('about.json', 'results.jsonl', 'tables.txt'): shutil.copyfile(f'{results}/{n}', f'{OUT}/{n}')
shutil.copytree(results + '/details', OUT + '/runs')
