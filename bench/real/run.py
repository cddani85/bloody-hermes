"""run.py AGENT TASK [TASK...]   Runs realistic tasks against a real model and appends one JSON line each to results-real.jsonl.

AGENT is blood or hermes. Every task starts with an empty agent home and an empty work folder, in a sealed-off view of
the machine (box.sh, needs root) without internet access, so the fix cannot be looked up. Settings come from the
environment: BHERMES, HERMES (the two programs), KEEP (folders the agents need, separated by colons), MODEL_URL (the
model server), OSS (see tasks.py), ROOT (scratch folder), LIMIT (seconds per prompt).
"""
import json, os, signal, subprocess, sys, time, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tasks import TASKS

HERE = os.path.dirname(os.path.abspath(__file__))
E = os.environ.get
ROOT, LIMIT = E("ROOT", "/tmp/rw"), int(E("LIMIT", "900"))
BHERMES = os.path.realpath(E("BHERMES", os.path.join(HERE, "../../bhermes")))
BIN = {"blood": "/work/bin/bhermes", "hermes": E("HERMES", "hermes")}
OUT = E("RESULTS", os.path.join(HERE, "../results-real.jsonl"))
PORT = 9100
agent = sys.argv[1]
home, work = f"{ROOT}/home-{agent}", f"{ROOT}/work"
env = {k: v for k, v in os.environ.items() if k in ("PATH", "LANG", "TERM")}
env.update(OPENAI_API_KEY="sk-local", HERMES_HOME="/work/home", BHERMES_HOME="/work/home", HOME="/root", PIP_NO_INDEX="1", PWD="/work/project")


def config():
    os.makedirs(home)
    with open(f"{home}/config.yaml", "w") as f:
        f.write(f"model:\n  provider: custom\n  base_url: http://127.0.0.1:{PORT}/v1\n  default: local\n  api_key: sk-local\n  context_length: 65536\n")
    if agent == "hermes" and E("HERMES_TOOLS"):
        os.symlink(E("HERMES_TOOLS"), f"{home}/tools")


def inside(box, *cmd):
    return ["nsenter", "-t", str(box.pid), "-m", "--wdns=/work/project", *cmd]


def usage(calls):
    t = {"calls": len(calls), "model_s": round(sum(c["ms"] for c in calls) / 1000, 1), "fresh_in": 0, "cached_in": 0, "out": 0, "errors": 0}
    for c in calls:
        t["errors"] += c["code"] != 200
        for line in reversed(c["res"].splitlines()):
            if '"timings"' in line:
                m = json.loads(line.removeprefix("data: "))["timings"]
                t["fresh_in"] += m["prompt_n"]
                t["cached_in"] += m.get("cache_n", 0)
                t["out"] += m["predicted_n"]
                break
    return t


for name in sys.argv[2:]:
    urllib.request.urlopen(E("MODEL_URL", "http://127.0.0.1:9200") + "/health", timeout=10).read()  # no model server, no test
    task, stamp = TASKS[name], f"{agent}-{name}-{int(time.time())}"
    for p in (home, work):
        if os.path.lexists(p):
            sys.exit(f"{p} is in the way")
    os.makedirs(work)
    os.makedirs(f"{ROOT}/done/{stamp}")
    log = f"{ROOT}/done/{stamp}/calls.jsonl"
    open(log, "w").close()
    config()
    task.setup(work)
    proxy = subprocess.Popen(["node", f"{HERE}/proxy.mjs"], env=dict(os.environ, PORT=str(PORT), UPSTREAM=E("MODEL_URL", "http://127.0.0.1:9200"), LOG=log))
    time.sleep(0.5)
    wall, answer, note = 0.0, "", ""
    box = subprocess.Popen(["unshare", "-m", "bash", f"{HERE}/box.sh", work, home, BHERMES, *filter(None, E("KEEP", "").split(":"))], stdout=subprocess.PIPE, text=True)
    if box.stdout.readline().strip() != "ready":
        sys.exit("box.sh failed")
    try:
        for prompt in task.prompts:
            t0 = time.time()
            p = subprocess.Popen(inside(box, BIN[agent], "-z", prompt, "--yolo"), env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                 stderr=open(f"{ROOT}/done/{stamp}/stderr.txt", "ab"), text=True)
            try:
                answer = p.communicate(timeout=LIMIT)[0]
            except subprocess.TimeoutExpired:
                p.send_signal(signal.SIGINT)
                try:
                    p.communicate(timeout=20)
                except subprocess.TimeoutExpired:
                    p.kill()
                note = f"no answer within {LIMIT} s"
            wall += time.time() - t0
            if p.returncode and not note:
                note = f"exit code {p.returncode}"
        time.sleep(1)
        why = task.check(work, answer)
    finally:
        if agent == "hermes":
            subprocess.run(inside(box, BIN[agent], "gateway", "stop"), env=env, capture_output=True, timeout=60)
        box.kill()
        box.wait()
        proxy.terminate()
        proxy.wait()
    with open(log) as f:
        u = usage([json.loads(x) for x in f])
    row = {"agent": agent, "task": name, "ok": not why, "why": why, "note": note, "wall_s": round(wall, 1), "agent_s": round(wall - u["model_s"], 1), **u}
    with open(f"{ROOT}/done/{stamp}/answer.txt", "w") as f:
        f.write(answer)
    os.rename(work, f"{ROOT}/done/{stamp}/work")
    os.rename(home, f"{ROOT}/done/{stamp}/home")
    with open(OUT, "a") as f:
        f.write(json.dumps(row) + "\n")
    print(json.dumps(row), flush=True)
