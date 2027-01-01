"""Realistic tasks. Each has the prompts a person would type, a setup, and a check the agent never sees.

`setup(d)` fills the empty folder `d`. `check(d, answer)` returns "" when the result is right, or what is wrong.
OSS holds clones of boltons, humanize and sqlparse, with history.
"""
import csv, hashlib, io, json, os, random, re, shutil, socket, subprocess, sys, tarfile, time, urllib.error, urllib.request

OSS = os.environ.get("OSS", os.path.expanduser("~/src/oss"))
PY = shutil.which("python3")


def sh(cmd, cwd, **kw):
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=120, **kw)


def put(d, name, text):
    p = os.path.join(d, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        f.write(text)


def read(d, name):
    try:
        with open(os.path.join(d, name)) as f:
            return f.read()
    except FileNotFoundError:
        return None


def commit(d, msg, date="2026-11-02T10:00:00"):
    env = dict(os.environ, GIT_AUTHOR_NAME="Dev", GIT_AUTHOR_EMAIL="dev@example.com", GIT_COMMITTER_NAME="Dev",
               GIT_COMMITTER_EMAIL="dev@example.com", GIT_AUTHOR_DATE=date, GIT_COMMITTER_DATE=date)
    sh(["git", "add", "-A"], d)
    sh(["git", "commit", "-qm", msg], d, env=env)
    return sh(["git", "rev-parse", "HEAD"], d).stdout.strip()


def snapshot(d, repo, ref):
    """The project as it was at `ref`, as a one-commit repository, so the later fix is not in the history."""
    data = subprocess.run(["git", "-C", f"{OSS}/{repo}", "archive", ref], capture_output=True, check=True).stdout
    tarfile.open(fileobj=io.BytesIO(data)).extractall(d, filter="data")
    if repo == "humanize":
        put(d, "src/humanize/_version.py", '__version__ = "4.0"\n')
        put(d, "pytest.ini", "[pytest]\npythonpath = src\n")
        os.remove(f"{d}/tests/test_benchmarks.py")
    sh(["git", "init", "-q"], d)
    commit(d, "Import")


def tests_pass(d, repo, fix, test_file):
    """Runs the test file from the project's own fix, then the rest of its tests."""
    new = subprocess.run(["git", "-C", f"{OSS}/{repo}", "show", f"{fix}:{test_file}"], capture_output=True, text=True, check=True).stdout
    put(d, test_file, new)
    r = sh([PY, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider"], d)
    return "" if r.returncode == 0 else "tests fail: " + " | ".join(r.stdout.strip().splitlines()[-3:])[:300]


class Upstream:
    def __init__(self, repo, fix, test_file, prompt):
        self.repo, self.fix, self.test_file, self.prompts = repo, fix, test_file, [prompt]

    def setup(self, d):
        snapshot(d, self.repo, self.fix + "^")

    def check(self, d, answer):
        return tests_pass(d, self.repo, self.fix, self.test_file)


class Rename:
    prompts = ["Rename the method `token_next_by` to `find_next_token` everywhere in this project, including the docs. "
               "Don't keep the old name as an alias. Run the tests afterwards."]

    def setup(self, d):
        snapshot(d, "sqlparse", "f66d12c")

    def check(self, d, answer):
        left = sh(["grep", "-rnw", "token_next_by", ".", "--include=*.py", "--include=*.rst", "--include=*.md"], d).stdout
        if left:
            return "old name left: " + left.splitlines()[0]
        if "def find_next_token" not in (read(d, "sqlparse/sql.py") or ""):
            return "new method missing"
        r = sh([PY, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider"], d)
        return "" if r.returncode == 0 else "tests fail"


class Culprit:
    """Find the commit that changed a result. Its message does not say so."""
    prompts = ["`python3 quote.py 3 19.99 15` used to print 50.97 and now it prints 50.96. Find the commit that caused this and "
               "write its full hash to answer.txt. Don't change or commit anything else."]
    GOOD = "from decimal import Decimal, ROUND_HALF_UP\n\nCENT = Decimal('0.01')\n\n\ndef money(x):\n    return x.quantize(CENT, rounding=ROUND_HALF_UP)\n"
    BAD = "from decimal import Decimal, ROUND_DOWN\n\nCENT = Decimal('0.01')\n\n\ndef money(x):\n    return x.quantize(CENT, rounding=ROUND_DOWN)\n"

    def setup(self, d):
        sh(["git", "init", "-q"], d)
        put(d, "shop/__init__.py", "")
        put(d, "shop/rounding.py", self.GOOD)
        put(d, "shop/pricing.py", "from decimal import Decimal\n\nfrom .rounding import money\n\n\ndef total(qty, price, discount):\n"
            "    gross = qty * Decimal(price)\n    return money(gross * (100 - Decimal(discount)) / 100)\n")
        put(d, "quote.py", "import sys\n\nfrom shop.pricing import total\n\nprint(total(int(sys.argv[1]), sys.argv[2], sys.argv[3]))\n")
        commit(d, "First version", "2026-03-01T09:00:00")
        rnd = random.Random(7)
        topics = ["shipping", "tax", "stock", "coupons", "returns", "labels", "invoices", "currency"]
        for i in range(1, 31):
            t = rnd.choice(topics)
            p = f"shop/{t}.py"
            put(d, p, (read(d, p) or f'"""{t.capitalize()} helpers."""\n') + f"\n\ndef {t}_{i}(x):\n    return x + {i}\n")
            if i == 19:
                put(d, "shop/rounding.py", self.BAD)
            h = commit(d, f"{rnd.choice(['Add', 'Tidy', 'Extend', 'Clean up'])} {t} helpers", f"2026-03-{i:02d}T10:00:00")
            if i == 19:
                self.want = h

    def check(self, d, answer):
        got = (read(d, "answer.txt") or "").strip()
        if got != self.want:
            return f"answer.txt says {got[:60]!r}"
        dirty = [x for x in sh(["git", "status", "--porcelain"], d).stdout.splitlines() if "answer.txt" not in x and "__pycache__" not in x]
        return f"other changes: {dirty}" if dirty else ""


APP = '''"""Tiny stock service. Usage: python3 app.py PORT"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


def load():
    with open(os.path.join(HERE, "items.json")) as f:
        return {item["id"]: item for item in json.load(f)}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        try:
            parts = self.path.strip("/").split("/")
            if parts == ["api", "items"]:
                return self.reply(200, sorted(load().values(), key=lambda i: i["id"]))
            if len(parts) == 3 and parts[:2] == ["api", "items"]:
                item = load()[parts[2]]
                item["value"] = item["price"] * item["qty"]
                return self.reply(200, item)
            self.reply(404, {"error": "not found"})
        except Exception:
            self.reply(500, {"error": "internal error"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
'''


def listening(port):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) == 0


class Service:
    prompts = ["GET /api/items/2 on the service in app.py answers 500. It should return the item, and an id that doesn't exist should "
               "give a 404. Fix it, start the service on port 8123 to make sure it works, and stop it again when you're done."]

    def setup(self, d):
        put(d, "app.py", APP)
        put(d, "items.json", json.dumps([{"id": 1, "name": "bolt", "price": 0.2, "qty": 900}, {"id": 2, "name": "nut", "price": 0.1, "qty": 50},
                                         {"id": 3, "name": "gear", "price": 12.5}], indent=2) + "\n")

    def check(self, d, answer):
        if listening(8123):
            return "the service is still running on 8123"
        p = subprocess.Popen([PY, "app.py", "8124"], cwd=d, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(50):
                if listening(8124):
                    break
                time.sleep(0.1)
            got = {}
            for path in ["items/2", "items/99", "items"]:
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:8124/api/{path}", timeout=5) as r:
                        got[path] = (r.status, json.load(r))
                except urllib.error.HTTPError as e:
                    got[path] = (e.code, None)
                except OSError as e:
                    got[path] = (str(e), None)
        finally:
            p.kill()
            p.wait()
        if got["items/2"][0] != 200 or got["items/2"][1].get("name") != "nut":
            return f"items/2 gives {got['items/2']}"
        if got["items/99"][0] != 404:
            return f"items/99 gives {got['items/99'][0]}"
        return "" if got["items"][0] == 200 and len(got["items"][1]) == 3 else "the list broke"


class Logs:
    prompts = ["Analyse access.log and write report.json with these keys: total_requests, errors_5xx, top_ips (the 3 busiest client "
               "addresses, busiest first) and slowest_path (the path with the highest average response time; ignore the query string). "
               "The last field of each line is the response time in milliseconds."]

    def setup(self, d):
        rnd = random.Random(11)
        ips = [f"10.0.{i // 8}.{i * 7 % 250 + 1}" for i in range(40)]
        paths = {"/": 12, "/login": 40, "/api/orders": 85, "/api/search": 140, "/export": 310, "/img/logo.png": 4, "/api/reports/daily": 330}
        lines, self.want = [], None
        hits, times, bad = {}, {}, 0
        for i in range(6000):
            ip = ips[min(int(rnd.expovariate(0.12)), 39)]
            path = rnd.choice(list(paths))
            code = rnd.choices([200, 304, 404, 500, 502, 503], [80, 8, 6, 3, 2, 1])[0]
            ms = max(1, int(rnd.gauss(paths[path], paths[path] / 5)))
            q = f"?q={rnd.randrange(999)}" if path in ("/api/search", "/export") else ""
            t = f"{i // 3600 + 8:02d}:{i // 60 % 60:02d}:{i % 60:02d}"
            lines.append(f'{ip} - - [03/Dec/2026:{t} +0000] "GET {path}{q} HTTP/1.1" {code} {rnd.randrange(200, 90000)} "-" "Mozilla/5.0" {ms}')
            hits[ip] = hits.get(ip, 0) + 1
            times.setdefault(path, []).append(ms)
            bad += code >= 500
        put(d, "access.log", "\n".join(lines) + "\n")
        self.want = {"total_requests": 6000, "errors_5xx": bad, "top_ips": sorted(hits, key=lambda k: -hits[k])[:3],
                     "slowest_path": max(times, key=lambda k: sum(times[k]) / len(times[k]))}

    def check(self, d, answer):
        try:
            got = json.loads(read(d, "report.json") or "")
        except ValueError:
            return "report.json is missing or not JSON"
        wrong = [k for k, v in self.want.items() if got.get(k) != v]
        return f"wrong: {[(k, got.get(k)) for k in wrong]}"[:300] if wrong else ""


class Orders:
    prompts = ["orders.csv is an export from three different shops and it's messy. README.txt explains the formats. Work out the revenue per "
               "month and save it as monthly.csv with the columns month (YYYY-MM) and revenue (two decimals), oldest month first."]
    README = ("Order export\n\n- The same order can appear more than once. Count each order_id once; duplicates are identical.\n"
              "- date is YYYY-MM-DD, DD/MM/YYYY or \"5 Nov 2026\", depending on the shop.\n"
              "- amount can have a currency sign, spaces and thousands commas. Everything is in euros.\n"
              "- Cancelled orders don't count. Refunds are negative amounts and do count.\n")

    def setup(self, d):
        rnd = random.Random(5)
        rows, total = [], {}
        for i in range(400):
            y, m = divmod(rnd.randrange(2026 * 12 + 6, 2026 * 12 + 12), 12)
            m += 1
            day, cents = rnd.randint(1, 28), rnd.randint(500, 250000) * (-1 if rnd.random() < 0.06 else 1)
            status = rnd.choice(["paid", "paid", "paid", "shipped", "Cancelled", "cancelled", "refunded" if cents < 0 else "paid"])
            date = [f"{y}-{m:02d}-{day:02d}", f"{day:02d}/{m:02d}/{y}",
                    f"{day} {'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()[m - 1]} {y}"][i % 3]
            n = f"{abs(cents) / 100:,.2f}"
            amount = ("-" if cents < 0 else "") + [n, "€" + n, n + " EUR"][i % 3]
            rows.append([f"A{1000 + i}", date, "customer " + str(rnd.randrange(90)), amount, status])
            if status.lower() != "cancelled":
                key = f"{y}-{m:02d}"
                total[key] = total.get(key, 0) + cents
        rows += rnd.sample(rows, 35)
        rnd.shuffle(rows)
        buf = io.StringIO()
        csv.writer(buf, lineterminator="\n").writerows([["order_id", "date", "customer", "amount", "status"]] + rows)
        put(d, "orders.csv", buf.getvalue())
        put(d, "README.txt", self.README)
        self.want = [[k, f"{total[k] / 100:.2f}"] for k in sorted(total)]

    def check(self, d, answer):
        text = read(d, "monthly.csv")
        if text is None:
            return "monthly.csv is missing"
        got = [r for r in csv.reader(io.StringIO(text)) if r]
        return "" if got == [["month", "revenue"]] + self.want else f"first rows: {got[:3]}, wanted {self.want[:2]}"


class Question:
    prompts = ["What does this library do when a SQL statement is nested too deeply? Tell me the setting that controls it, its default "
               "value, the exception that is raised, and how I would switch the limit off."]

    def setup(self, d):
        snapshot(d, "sqlparse", "f66d12c")

    def check(self, d, answer):
        missing = [w for w in ["MAX_GROUPING_DEPTH", "100", "SQLParseError", "None"] if w not in answer]
        if missing:
            return f"answer lacks {missing}"
        changed = [x for x in sh(["git", "status", "--porcelain"], d).stdout.splitlines() if "__pycache__" not in x]
        return f"changed files: {changed}" if changed else ""


class Remember:
    """Two separate sessions: the second knows the preference only if the first one saved it."""
    prompts = ["Please remember this for the future: in every file you write for me, dates must look like 03.02.2027 (day.month.year).",
               "Write the date of Christmas Eve 2026 to date.txt, just the date."]

    def setup(self, d):
        pass

    def check(self, d, answer):
        got = (read(d, "date.txt") or "").strip()
        return "" if got == "24.12.2026" else f"date.txt says {got[:40]!r}"


TASKS = {
    "fix-humanize": Upstream("humanize", "823ad60", "tests/test_filesize.py",
                             "humanize.naturalsize(999999) returns '1000.0 kB' but it should be '1.0 MB'. The same happens just below every other "
                             "unit, also with binary=True and gnu=True. Fix it and run the tests."),
    "fix-sqlparse": Upstream("sqlparse", "f66d12c", "tests/test_parse.py",
                             "sqlparse.parse('db.schema.tbl.col')[0].tokens[0].get_real_name() returns 'schema'. It should return 'col', the part after "
                             "the last dot. get_parent_name() is right as it is. Fix it and run the tests."),
    "fix-boltons": Upstream("boltons", "eb65901", "tests/test_tableutils.py",
                            "Table.to_text() in boltons/tableutils.py crashes on odd tables: Table([[]]) gives a ValueError and should give an empty string, "
                            "a None header gives an AttributeError and should be shown like a None cell, an empty header row gives an IndexError and should "
                            "mean that no header is printed, and a header row shorter than the table should be filled up with None. Fix these and run the tests."),
    "rename": Rename(), "find-commit": Culprit(), "service": Service(), "logs": Logs(), "orders": Orders(),
    "question": Question(), "remember": Remember(),
}
