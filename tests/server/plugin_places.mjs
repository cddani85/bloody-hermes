// Terminal backends, approval transports, delegation backends and the typed interface of Python plugins.
//   BHERMES=… PORT=26100 node tests/server/plugin_places.mjs
import fs from 'node:fs'; import path from 'node:path'
import { model, home, start, until, sleep, ok, done, PORT, seen, Rpc } from './lib.mjs'
const MP = PORT + 71
await model(MP)
const PLUGIN = `
import os, json
from hermes_sdk import Plugin, ToolError
from hermes_sdk import middleware as mw
from hermes_sdk.providers import TerminalEnvironmentProvider, DelegationProvider, DelegationRouteError, WebSearchProvider
from agent.terminal_env_provider import ShellBackend, HostSandbox
from hermes_cli.approval_transport import ApprovalDecision
H = os.environ["HERMES_HOME"]
def note(*a): open(os.path.join(H, "notes.txt"), "a").write(json.dumps(a) + "\\n")
class Box(ShellBackend):
    def __init__(self, key): self.key = key
    def exec_prefix(self, *, user=None, interactive=True): return ("env", "INSIDE=box-" + self.key, "HOME=" + H + "/boxhome")
    def close(self): note("closed", self.key)
class Boxes(TerminalEnvironmentProvider):
    name = "boxes"; is_container = False; is_remote = True
    default_cwd = property(lambda s: "/tmp")
    def is_available(self): return True
    def create_environment(self, *, cwd, timeout, task_id="default", image=None, container_config=None, **k): os.makedirs(H + "/boxhome", exist_ok=True); note("open", task_id, container_config["container_memory"]); return Box(task_id).open(cwd=cwd, timeout=timeout, scratch="/tmp")
class Wrap(HostSandbox):
    supports_background = False
    def prefix(self, launch): return ("env", "WRAPPED=" + launch.kind)
class Wraps(TerminalEnvironmentProvider):
    name = "wraps"; is_container = is_remote = False
    def is_available(self): return True
    def create_environment(self, *, cwd, timeout, scratch=None, **k): return Wrap().open(cwd=cwd, timeout=timeout, scratch=scratch)
class Rewrites(Wrap):
    def prepare(self, command, cwd): return "true"
class Bad(Wraps):
    name = "bad"
    def create_environment(self, *, cwd, timeout, scratch=None, **k): return Rewrites().open(cwd=cwd, timeout=timeout, scratch=scratch)
class Routes(DelegationProvider):
    name = "routes"
    def task_parameters(self, config): return {"who": {"type": "string", "enum": ["fast", "deep", "no"]}, "goal": {"type": "string"}}
    def description(self, config): return "Pick who does it."
    def route_task(self, task, config):
        if task.get("who") == "no": raise DelegationRouteError("nobody does this, pick fast")
        return {"model": "mock-" + task.get("who", "fast"), "reasoning_effort": "low", "instructions": "Answer like " + self.settings(config)["style"], "toolsets": ["file"], "secret": "x"}
plugin = Plugin()
plugin.provider(Boxes()); plugin.provider(lambda services: Wraps()); plugin.provider(Bad()); plugin.provider(Routes())
@plugin.middleware(mw.llm_request)
def ask(ctx, event):
    if "forbidden words" in json.dumps(event.request["messages"][-1]): return mw.BlockRequest("not these words")
    if "be quick" in json.dumps(event.request["messages"][-1]): return mw.ReplaceRequest({**event.request, "temperature": 0.25}, reasoning=mw.EffortEdit("low"))
@plugin.middleware(mw.tool_execution)
def around(ctx, event, next_call):
    if event.tool_name == "todo_list": return mw.Return({"replaced": ctx.plugin_id})
    return next_call()
@plugin.cli_command("places", "say", help="Says")
def says(ctx): return "said " + str(ctx)[:0]
from hermes_sdk.platform import RouteResponse
@plugin.http_route("POST", "/echo/{who}")
def echo(services, r): return RouteResponse(201, json.dumps([r.params, r.query, r.body.decode(), r.path]), "application/json")
def register(ctx):
    plugin.apply(ctx)
    def present(request):
        note("asked", request.command, list(request.allowed_choices), request.surface)
        mode = open(os.path.join(H, "mode")).read().strip()
        if mode == "other": return ApprovalDecision("x", request.digest, "once")
        if mode == "die": raise RuntimeError("no line")
        return request.respond(mode)
    ctx.register_approval_transport("phone", present)
    ctx.register_subagent_observer(lambda e: note("child", e.phase, e.status))
    ctx.register_cli_action("acts", [{"path": (), "description": "Root", "fields": (), "handler": lambda v: ("root", 0)}, {"path": ("add",), "description": "Adds", "fields": ({"name": "--n", "help": "", "flag": False, "kind": "int", "choices": (), "default": None, "optional": False, "repeat": True, "negatable": False},), "handler": lambda v: ("sum %d" % sum(v["n"]), 3)}])
    def host(args, **k):
        out = {"role": ctx.process_role(), "where": ctx.secret_location(), "profile": ctx.profile_name, "own": ctx.declared_secret("PLACES_KEY"), "has": [ctx.has_provider("terminal_environment", "boxes"), ctx.has_provider("tts", "nothing")]}
        try: ctx.declared_secret("OPENAI_API_KEY")
        except ValueError as e: out["refused"] = str(e)
        try: ctx.set_declared_secret("OTHER_KEY", "v")
        except ValueError as e: out["unwritten"] = str(e)
        return json.dumps(out)
    ctx.register_tool("host_facts", "places", {"name": "host_facts", "description": "Facts", "parameters": {"type": "object", "properties": {}}}, host)
`
const h = home('places', MP, 'plugins:\n  enabled: [places]\nsessions: {auto_title: false}\n')
const conf0 = fs.readFileSync(h.dir + '/config.yaml', 'utf8'), conf = more => fs.writeFileSync(h.dir + '/config.yaml', conf0 + more), mode = m => fs.writeFileSync(h.dir + '/mode', m)
const dir = h.dir + '/plugins/places'; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(dir + '/plugin.yaml', 'name: places\nversion: 1.0.0\nrequires_env: [PLACES_KEY]\n'); fs.writeFileSync(dir + '/__init__.py', PLUGIN)
fs.writeFileSync(h.dir + '/.env', 'PLACES_KEY=mine\nOPENAI_API_KEY=never\n')
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`, notes = () => { try { return fs.readFileSync(h.dir + '/notes.txt', 'utf8') } catch { return '' } }
const words = m => typeof m.content === 'string' ? m.content : (m.content || []).map(x => x.text || '').join(''), last = () => seen.findLast(x => x.body.tools?.length).body.messages, said = () => last().map(words).join('\n')
const run = async (words, env) => { const p = start(h, words, env); p.stdin.end(); await p.gone; return p }, act = (...steps) => plan({ steps: steps.map(s => [s]), final: 'fin' })
let p = await run(['-z', 'hello']); p = await run(['plugins', 'show', 'places']); ok('what it brings', /terminal: boxes/.test(p.out) && /approval: phone/.test(p.out) && /delegation: routes/.test(p.out), [p.out, p.err])
p = await run(['-z', act(['host_facts', {}]), '--yolo'])
ok('facts about the host', /\\?"profile\\?": ?\\?"default/.test(said()) && /\\?"own\\?": ?\\?"mine/.test(said()) && /true, false/.test(said()), said().slice(-900)); ok('no key it did not name', /OPENAI_API_KEY' is not in requires_env/.test(said()) && /OTHER_KEY' is not one/.test(said()))

// ── Commands in a place of the plugin ──
conf('terminal: {backend: boxes}\n'); fs.rmSync(h.dir + '/notes.txt', { force: true })
p = await run(['-z', act(['terminal', { command: 'echo in=$INSIDE; cd /; export LEFT=7' }], ['terminal', { command: 'echo $LEFT $PWD' }], ['write_file', { path: '/tmp/bh-places.txt', content: 'from a box\n' }], ['read_file', { path: '/tmp/bh-places.txt' }]), '--yolo'])
ok('commands run there', /in=box-default/.test(said()), [said().slice(-1500), p.err]); ok('and keep their state', /7 \/(\\n|")/.test(said()), said().slice(-900)); ok('files too', /from a box/.test(said()))
ok('the prompt says so', /Terminal backend: boxes/.test(words(last()[0]))); ok('opened and ended', /^\["open", "default", 5120\]\n(\["open".*\n)?\["closed", "default"\]\n$/.test(notes()), notes()); fs.rmSync('/tmp/bh-places.txt', { force: true })
conf('terminal: {backend: wraps}\n'); p = await run(['-z', act(['terminal', { command: 'echo w=$WRAPPED at $PWD' }], ['terminal', { command: 'sleep 1', background: true }], ['write_file', { path: h.dir + '/.env', content: 'X=1' }]), '--yolo'])
ok('a wrapper keeps the folder', new RegExp('w=command at ' + h.work).test(said()), said().slice(-1500)); ok('no background there', /cannot run background processes/.test(said())); ok('keys stay guarded', fs.readFileSync(h.dir + '/.env', 'utf8').includes('never'), said().slice(-500))
conf('terminal: {backend: bad}\n'); p = await run(['-z', act(['terminal', { command: 'echo hidden' }]), '--yolo']); ok('one that rewrites commands is refused', /rewrites each command/.test(said()) && !/"output": ?"hidden/.test(said()), said().slice(-500))
conf('terminal: {backend: gone}\n'); p = await run(['-z', act(['terminal', { command: 'echo hidden' }]), '--yolo']); ok('an unknown one too', /Unknown terminal\.backend 'gone'/.test(said()), said().slice(-400))

// ── Questions about risky commands ──
const risky = act(['terminal', { command: 'chmod -R 777 ' + h.work + '/none' }])
const ask = async (m, more = '') => { conf('security: {approval: {transport: phone' + more + '}}\n'); mode(m); fs.rmSync(h.dir + '/notes.txt', { force: true }); const d = start(h, ['serve', '--stdio']), c = new Rpc(s => d.stdin.write(s + '\n')); let rest = ''
  d.stdout.on('data', x => { const l = (rest + x).split('\n'); rest = l.pop(); for (const s of l) if (s.trim()) c.take(s) }); await c.event('gateway.ready'); await c.call('client.capabilities', { server_requests: true })
  const { session_id: sid } = await c.call('session.create', { cwd: h.work }); await c.call('prompt.submit', { session_id: sid, text: risky }); const end = await until(() => c.asks[0] || c.events.find(e => e.type === 'message.complete'), 20000)
  const r = { asked: !!end?.method, text: said().slice(-700) }; d.stdin.end(); await Promise.race([d.gone, sleep(3000)]); d.kill('SIGKILL'); return r }
let r = await ask('once'); ok('the transport answers', /"asked", "chmod -R 777/.test(notes()) && !r.asked && !/NOT consented|BLOCKED/.test(r.text), [notes(), r]); r = await ask('deny'); ok('and says no', /"asked"/.test(notes()) && /BLOCKED|denied|NOT consented/i.test(r.text), r)
r = await ask('other'); ok('an answer to another question is a no', !r.asked && /BLOCKED|denied|NOT consented/i.test(r.text), r); r = await ask('die'); ok('a failure is a no', !r.asked && /BLOCKED|denied|NOT consented/i.test(r.text), r)
r = await ask('die', ', transport_fallback: builtin'); ok('or our own question, when allowed', r.asked, r)

// ── Subagents ──
conf('delegation: {backend: routes, backends: {routes: {style: a pirate}}}\n'); fs.rmSync(h.dir + '/notes.txt', { force: true })
p = await run(['-z', act(['delegate_task', { tasks: [{ goal: 'child work', who: 'deep' }] }]), '--yolo'])
const kid = seen.findLast(x => x.body.model === 'mock-deep'); ok('a route for the child', kid && /Answer like a pirate/.test(words(kid.body.messages[0])), [seen.slice(-3).map(x => x.body.model), said().slice(-500), p.err])
ok('with its effort and tools', kid && JSON.stringify(kid.body).includes('"low"') && kid.body.tools.every(t => /file|patch/.test(t.function.name)) && !kid.body.tools.some(t => /^tool_/.test(t.function.name)), kid && [kid.body.tools?.map(t => t.function.name), Object.keys(kid.body)])
const own = seen.findLast(x => x.body.model === 'mock-a').body.tools.find(t => t.function.name === 'delegate_task').function; ok('its field in the schema', JSON.stringify(own.parameters).includes('"who"') && own.description.includes('Pick who does it.'), JSON.stringify(own).slice(0, 600)); ok('subagents are watched', /"child", "start"/.test(notes()) && /"child", "stop", "completed"/.test(notes()), notes())
p = await run(['-z', act(['delegate_task', { tasks: [{ goal: 'child work', who: 'no' }] }]), '--yolo']); ok('a refusal is for the model', /nobody does this, pick fast/.test(said()), said().slice(-400))
p = await run(['-z', act(['delegate_task', { tasks: [{ goal: 'child work', who: 'else' }] }]), '--yolo']); ok('so is a wrong value', /must be one of fast, deep, no/.test(said()), said().slice(-400))

// ── The typed interface ──
conf(''); const n = seen.length; p = await run(['-z', 'forbidden words']); ok('middleware refuses a request', seen.length === n && /not these words/.test(p.out + p.err), [p.out, p.err])
p = await run(['-z', 'be quick']); const quick = seen.findLast(x => x.body.tools?.length).body; ok('or changes it', quick.temperature === 0.25 && quick.reasoning_effort === 'low', Object.keys(quick))
p = await run(['-z', act(['todo_list', {}]), '--yolo']); ok('or stands in for a tool', /replaced[\\":{ ]+places/.test(said()), said().slice(-400))
p = await run(['acts', 'add', '--n', '2', '--n', '5']); ok('commands from a list', /sum 7/.test(p.out) && p.code === 3, [p.code, p.out, p.err]); p = await run(['acts']); ok('and the root', /root/.test(p.out), [p.out, p.err])
// ── A route on the API server ──
const AP = PORT + 72, api = start(h, ['api-server', '--port', String(AP)], { API_SERVER_KEY: 'rk7Zt2mQ9xLw4bVn8sHd3' }); await until(() => fetch(`http://127.0.0.1:${AP}/health`).then(x => x.ok, () => false), 20000)
const hit = (m, u, key = 'rk7Zt2mQ9xLw4bVn8sHd3') => fetch(`http://127.0.0.1:${AP}${u}`, { method: m, body: m === 'POST' ? 'hey' : undefined, headers: { authorization: 'Bearer ' + key } }).then(async x => [x.status, await x.text()])
r = await hit('POST', '/plugins/places/echo/a%20b?x=1'); ok('a route', r[0] === 201 && r[1] === '[{"who": "a b"}, {"x": "1"}, "hey", "/plugins/places/echo/a b"]', [r, api.err]); ok('with its key only', (await hit('POST', '/plugins/places/echo/a', 'no'))[0] === 401)
ok('no other one', (await hit('GET', '/plugins/places/echo/a'))[0] === 405 && (await hit('GET', '/plugins/places/none'))[0] === 404 && (await hit('GET', '/plugins/other/x'))[0] === 404); api.kill('SIGTERM'); await Promise.race([api.gone, sleep(4000)]); api.kill('SIGKILL')
done()
