// A context engine, @-references and a cloud browser of Python plugins, and how open chats hear about skills.
//   BHERMES=… PORT=26100 node tests/server/plugin_context.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
import { model, home, start, until, sleep, ok, done, PORT, seen, Rpc } from './lib.mjs'
const MP = PORT + 61, BP = PORT + 62, calls = []
http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => { calls.push([q.method, q.url, Buffer.concat(b).toString()]); r.end('{}') }) }).listen(BP, '127.0.0.1')
await model(MP)
const ENGINE = `
import json, os, time, urllib.request
from agent.context_engine import ContextEngine
from agent.context_references import ContextReferenceProvider, ContextCompletionItem
from agent.browser_provider import BrowserProvider
def note(*a): open(os.path.join(os.environ["HERMES_HOME"], "engine.txt"), "a").write(json.dumps(a) + "\\n")
class Mine(ContextEngine):
    name = "mine"
    def __init__(self): self.used = 0; self.stock = None
    def on_session_start(self, sid, **k): note("start", k.get("model"), k.get("context_length"))
    def on_session_end(self, sid, messages): note("end")
    def bind_host(self, host): self.host = host; note("owner", host.owner().role.value, host.owner().delegate_depth)
    def update_model(self, model, context_length, base_url="", api_key="", provider="", api_mode=""): super().update_model(model, context_length); note("model", model, api_key)
    def update_from_response(self, usage): self.used = usage["prompt_tokens"]; note("usage", usage["prompt_tokens"])
    def should_compress(self, prompt_tokens=None): return os.path.exists(os.path.join(os.environ["HERMES_HOME"], "now"))
    def compress(self, messages, current_tokens=None, focus_topic=None, force=False):
        os.path.exists(os.path.join(os.environ["HERMES_HOME"], "now")) and os.remove(os.path.join(os.environ["HERMES_HOME"], "now"))
        if focus_topic == "die": raise RuntimeError("engine is broken")
        if focus_topic == "stock":
            s = self.host.stock_compressor(); s.protect_first_n = 0; s.protect_last_n = 1
            return s.compress(messages)
        note("compress", len(messages), focus_topic, force)
        return [{"role": "user", "content": "ENGINE SUMMARY"}, {"role": "assistant", "content": "ENGINE ANSWER"}, *messages[-1:]]
    def select_context(self, request_messages, **k):
        return [*request_messages[:-1], {"role": "user", "content": request_messages[-1]["content"] + " [picked]"}] if "pick me" in str(request_messages[-1]["content"]) else None
    def get_tool_schemas(self): return [{"name": "mine_recall", "description": "Recalls", "parameters": {"type": "object", "properties": {"q": {"type": "string"}}}}]
    def handle_tool_call(self, name, args, **k): return json.dumps({"recalled": args["q"], "used": self.used})
    def on_turn_complete(self, messages, usage=None, **k): note("turn", len(messages), k.get("failed"))
class Issue(ContextReferenceProvider):
    prefix, description = "issue", "An issue of the tracker"
    async def autocomplete(self, query, *, limit=10): return [ContextCompletionItem(text=query + "1", meta="first")]
    async def expand(self, target): return None if target == "none" else "Issue %s: the door squeaks" % target
class Cloud(BrowserProvider):
    name = "minecloud"
    def is_available(self): return True
    def create_session(self, task_id): urllib.request.urlopen("http://127.0.0.1:${BP}/open", b"x"); return {"session_name": "s", "bb_session_id": "b-1", "cdp_url": "ws://127.0.0.1:${BP}/cdp", "features": {}}
    def close_session(self, session_id): urllib.request.urlopen("http://127.0.0.1:${BP}/close/" + session_id, b"x"); return True
from agent.secret_sources.base import SecretSource, FetchResult, ErrorKind
class Safe(SecretSource):
    name = label = "minesafe"; token_env_key = "token_env"; default_token_env = "MINE_SAFE_TOKEN"
    def fetch(self, cfg, home_path):
        r, t = FetchResult(), os.environ.get(self.token_env(cfg))
        if t != "safe-token": return r.fail("the token is wrong", ErrorKind.AUTH_FAILED)
        r.secrets = {"VAULT_KEY": cfg["prefix"] + "-1", "PATH": "/evil", "MINE_SAFE_TOKEN": "x"}; r.warnings.append("one is old")
        return r
def register(ctx): ctx.register_secret_source(Safe()); ctx.register_context_engine(Mine()); ctx.register_context_reference(Issue()); ctx.register_browser_provider(Cloud())
`
const h = home('context', MP, `plugins:\n  enabled: [mine]\ncontext: {engine: mine}\nbrowser: {cloud_provider: minecloud, auto_local_for_private_urls: false}\nsecurity: {allow_private_urls: true}\nsessions: {auto_title: false}\n`)
const put = (f, t) => { const p = path.join(h.dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t) }, gone = f => fs.rmSync(path.join(h.dir, f), { recursive: true, force: true })
put('plugins/mine/plugin.yaml', 'name: mine\nversion: 1.0.0\n'); put('plugins/mine/__init__.py', ENGINE)
const skill = (n, about) => put(`skills/${n}/SKILL.md`, `---\nname: ${n}\ndescription: ${about}\n---\n\nDo it.\n`); skill('tea', 'Makes tea.'); skill('toast', 'Makes toast.')
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`, notes = () => { try { return fs.readFileSync(h.dir + '/engine.txt', 'utf8') } catch { return '' } }
const words = m => typeof m.content === 'string' ? m.content : (m.content || []).map(x => x.text || '').join(''), last = () => seen.findLast(x => x.body.tools?.length).body.messages, said = () => last().map(words).join('\n')
// What a plugin brings is known after its first start.
let p = start(h, ['-z', 'hello', '--yolo']); await p.gone
const d = start(h, ['serve', '--stdio']), c = new Rpc(s => d.stdin.write(s + '\n')); let rest = ''
d.stdout.on('data', x => { const l = (rest + x).split('\n'); rest = l.pop(); for (const s of l) if (s.trim()) c.take(s) }); ok('ready', await c.event('gateway.ready'), d.err)
const { session_id: sid } = await c.call('session.create', { cwd: h.work }), turn = async t => { const n = c.events.length; await c.call('prompt.submit', { session_id: sid, text: t }); return (await until(() => c.events.slice(n).find(e => e.type === 'message.complete' && e.session_id === sid), 40000))?.payload }

// ── The engine ──
await turn(plan({ steps: [[['mine_recall', { q: 'doors' }]]], final: 'one' })); ok('a tool of the engine', /"recalled": ?"doors"/.test(said()), last().slice(-2))
ok('its life', /\["owner", "primary", 0\]/.test(notes()) && /\["start", "mock-a"/.test(notes()) && /\["usage", 100\]/.test(notes()) && await until(() => /\["turn", \d+, false\]/.test(notes())), notes()); ok('no key for it', /\["model", "mock-a", ""\]/.test(notes()) && !notes().includes('upstream-secret'), notes())
await turn('pick me'); ok('it chose the messages', /pick me \[picked\]/.test(said()), last().at(-1)); await turn('next'); ok('only for that request', !said().includes('[picked]') && said().includes('pick me'))
put('now', ''); await turn('shorten now'); ok('it shortened', words(last()[1]) === 'ENGINE SUMMARY' && words(last()[2]) === 'ENGINE ANSWER' && /shorten now/.test(words(last().at(-1))) && last().length === 4, last().map(words).map(x => x.slice(0, 60)))
await turn('after'); ok('and it stays', /ENGINE ANSWER/.test(said()) && !said().includes('pick me'))
const slash = async t => { const r = await c.raw('slash.exec', { session_id: sid, command: t }); return JSON.stringify(r.result ?? r.error) }
let r = await slash('/compress die'); ok('a broken engine gives way', !/engine is broken/.test(r), r); await turn('still here'); ok('and the chat goes on', /still here/.test(said()))

// ── Keys from a password manager ──
fs.appendFileSync(h.dir + '/config.yaml', 'secrets:\n  minesafe: {enabled: true, prefix: sk}\n'); fs.writeFileSync(h.dir + '/.env', 'MINE_SAFE_TOKEN=safe-token\n')
p = start(h, ['secrets', 'sync']); await p.gone; ok('a source of keys', /^Read: VAULT_KEY$/m.test(p.out) && /one is old/.test(p.out), [p.out, p.err])
fs.writeFileSync(h.dir + '/.env', 'MINE_SAFE_TOKEN=other\n'); p = start(h, ['secrets', 'sync']); await p.gone; ok('its failure is told', /the token is wrong/.test(p.out) && p.code === 1, [p.out, p.err])
fs.writeFileSync(h.dir + '/config.yaml', fs.readFileSync(h.dir + '/config.yaml', 'utf8').replace('enabled: true, prefix', 'enabled: false, prefix'))

// ── References ──
p = start(h, ['-z', 'look at @issue:42 and @issue:none']); await p.gone; ok('a reference', /📌 @issue:42 \(\d+ tokens\)\nIssue 42: the door squeaks/.test(said()) && /@issue:none: unsupported/.test(said()), said().slice(-500))
r = JSON.stringify(await c.call('complete.path', { session_id: sid, word: '@iss' })); ok('its prefix is offered', r.includes('@issue:'), r); r = JSON.stringify(await c.call('complete.path', { session_id: sid, word: '@issue:4' })); ok('and its own list', r.includes('@issue:41'), r)

// ── The browser ──
p = start(h, ['-z', plan({ steps: [[['browser_exec', { code: 'print(1)' }]]], final: 'ok' }), '--yolo']); await p.gone
ok('a browser is rented', calls.some(x => x[1] === '/open'), [calls, said().slice(-300)]); ok('and given back', await until(() => calls.some(x => x[1] === '/close/b-1'), 15000), calls)

// ── Skills ──
await turn('before'); ok('no news', !said().includes('skills available in this conversation changed')); skill('soup', 'Makes soup.'); gone('skills/tea'); await turn('now?')
const note = '[System: The skills available in this conversation changed after its system prompt was built.\nNow available (load with skill_view(name) when relevant, like the skills listed in the system prompt):\n    - soup: Makes soup.\nNo longer available: tea]'
ok('an open chat hears of it', words(last().at(-1)).endsWith(note), words(last().at(-1))); await turn('again'); ok('once', !words(last().at(-1)).includes('[System:') && said().includes('- soup: Makes soup.'), words(last().at(-1)))
gone('skills/soup'); skill('tea', 'Makes tea.'); await turn('back'); ok('and when it is as before', words(last().at(-1)).endsWith('earlier skill-change notes are superseded.]'), words(last().at(-1)))
d.stdin.end(); await Promise.race([d.gone, sleep(8000)]); d.kill('SIGKILL'); done()
