// Python plugins that bring services, models and chat platforms, written the way Hermes's plugins are, against stand-ins.
//   BHERMES=… PORT=26100 node tests/server/plugin_kinds.mjs
// HERMES_PLUGINS=<hermes>/plugins PYTHON=<python with httpx, aiohttp, pydantic> also runs unchanged copies of Hermes's own.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
import { model, home, start, until as soon, sleep, ok, done, PORT, seen } from './lib.mjs'
const MP = PORT + 1, CP = PORT + 2, LP = PORT + 3, BASE = `http://127.0.0.1:${CP}`
const until = (f, ms = 30000) => soon(f, Math.max(ms, 30000))
const inbox = [], sent = [], posts = [], heads = []; let waiting = null, dropped = 0
const say = (text, more = {}) => { inbox.push({ text, chat: '5', user: '7', id: 'm' + Math.random(), ...more }); waiting?.() }
http.createServer((q, r) => {
  const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
    const body = Buffer.concat(b).toString(), json = o => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)) }; heads.push([q.url, q.headers])
    if (q.url === '/updates') { if (!inbox.length) await new Promise(f => { waiting = f; setTimeout(f, 1500) }); if (dropped) { dropped--; r.statusCode = 500; return r.end() } return json(inbox.splice(0)) }
    if (q.url.startsWith('/topic/json')) { r.writeHead(200, { 'content-type': 'application/x-ndjson' }); r.write('{"event":"open"}\n'); ntfy = r; return }
    posts.push([q.url, body, q.headers]); if (q.url === '/send') sent.push(JSON.parse(body))
    json({ ok: true, id: 'out' + posts.length })
  })
}).listen(CP, '127.0.0.1')
let ntfy = null
const MINE = `
import asyncio, json, os, threading, time, urllib.request
from pathlib import Path
from gateway.config import Platform
from gateway.platforms.base import BasePlatformAdapter, SendResult
from gateway.platforms.event import MessageEvent, MessageType
from agent.web_search_provider import WebSearchProvider
from agent.image_gen_provider import ImageGenProvider, success_response, save_b64_image
from agent.tts_provider import TTSProvider
from agent.transcription_provider import TranscriptionProvider
from providers.base import ProviderProfile
BASE = os.environ.get("MINE_URL", "")
def post(path, d):
    return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, json.dumps(d).encode(), {"Authorization": "Bearer " + os.environ.get("MINE_TOKEN", "none")}), timeout=10).read())
class Chat(BasePlatformAdapter):
    supports_edit = True
    def __init__(self, config): super().__init__(config, Platform("mine")); self.task = None
    async def connect(self, *, is_reconnect=False):
        self._mark_connected(); self.task = asyncio.create_task(self.poll()); return True
    async def disconnect(self):
        if self.task: self.task.cancel()
        self._mark_disconnected()
    async def poll(self):
        while True:
            try: rows = json.loads(await asyncio.to_thread(lambda: urllib.request.urlopen(BASE + "/updates", timeout=10).read()))
            except Exception as e: self._set_fatal_error("lost", "the line went dead", retryable=True); await self._notify_fatal_error(); return
            for m in rows:
                if m.get("die"): os._exit(3)
                await self.handle_message(MessageEvent(text=m["text"], message_type=MessageType.TEXT, source=self.build_source(chat_id=m["chat"], chat_type=m.get("type", "dm"), user_id=m["user"], user_name="Ann"), message_id=m["id"]))
    async def send(self, chat_id, content, reply_to=None, metadata=None): r = await asyncio.to_thread(post, "/send", {"to": chat_id, "text": content}); return SendResult(success=True, message_id=r["id"])
    async def send_document(self, chat_id, file_path, caption=None, file_name=None, reply_to=None, metadata=None, **k): await asyncio.to_thread(post, "/send", {"to": chat_id, "file": Path(file_path).read_text(), "caption": caption}); return SendResult(success=True, message_id="f1")
    async def get_chat_info(self, chat_id): return {"name": chat_id, "type": "dm"}
class Web(WebSearchProvider):
    name = "mineweb"; display_name = "Mine"
    def is_available(self): return True
    def supports_search(self): return True
    def supports_extract(self): return True
    def search(self, query, limit=5): return {"success": True, "data": {"web": [{"title": "Found " + query, "url": "https://example.com/a", "description": "d " + os.environ.get("OTHER" + "_KEY", "no-other"), "position": 1}]}}
    async def extract(self, urls, **k): return [{"url": u, "title": "T", "content": "page of " + u} for u in urls]
class Pics(ImageGenProvider):
    name = "minepics"
    def is_available(self): return True
    def generate(self, prompt, aspect_ratio="landscape", **k): return success_response(image=str(save_b64_image("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", prefix="mine")), model="m", prompt=prompt, aspect_ratio=aspect_ratio, provider=self.name)
class Say(TTSProvider):
    name = "minevoice"
    def synthesize(self, text, output_path, **k): Path(output_path).write_bytes(b"ID3" + text.encode()); return output_path
class Hear(TranscriptionProvider):
    name = "mineears"
    def transcribe(self, file_path, **k): return {"success": True, "transcript": "heard %d" % len(Path(file_path).read_bytes()), "provider": self.name}
class Prof(ProviderProfile):
    def build_api_kwargs_extras(self, **k): return {"top_k": 7}, {}
def register(ctx):
    log = lambda name: lambda **k: open(os.path.join(os.environ["HERMES_HOME"], "events.txt"), "a").write(name + " " + json.dumps({a: b for a, b in k.items() if isinstance(b, (str, int, dict, list))}) + ("" if name != "llm_http_response" else " ct=%s" % k["get_header"]("Content-Type")) + "\\n")
    ctx.register_platform(name="mine", label="My Chat", adapter_factory=lambda c: Chat(c), check_fn=lambda: True, required_env=["MINE_TOKEN", "MINE_URL"], allowed_users_env="MINE_FRIENDS", max_message_length=900, platform_hint="You are on My Chat.", cron_deliver_env_var="MINE_HOME", trusted_inbound=True)
    ctx.register_web_search_provider(Web()); ctx.register_image_gen_provider(Pics()); ctx.register_tts_provider(Say()); ctx.register_transcription_provider(Hear())
    for e in ("llm_http_response", "on_steer_drained", "gateway_platform_event"): ctx.register_hook(e, log(e))
    def failed(error_message="", **k):
        log("failed")(error_message=error_message)
        return {"reason": "format_error", "message": "the plugin knows better"} if "scripted" in error_message else None
    ctx.register_hook("transform_api_error_classification", failed)
`
const MODEL = `
from providers import register_provider
from providers.base import ProviderProfile
class P(ProviderProfile):
    def build_extra_body(self, **k): return {"top_k": 7}
register_provider(P(name="minemodel", env_vars=("MINE_MODEL_KEY",), base_url="http://127.0.0.1:${MP}/v1", default_headers={"x-mine": "1"}, fallback_models=("mock-a",)))
`
await model(MP)
const PY = process.env.PYTHON ? `  host: {python: ${process.env.PYTHON}}\n` : ''
const h = home('kinds', MP, `plugins:\n  enabled: [mine, mymodel]\n${PY}web: {search_backend: mineweb, extract_backend: mineweb}\nimage_gen: {provider: minepics}\ntts: {provider: minevoice}\nstt: {provider: mineears}\nsessions: {auto_title: false}\nsecurity: {allow_private_urls: true}\n`)
const put = (n, code, kind) => { const d = path.join(h.dir, 'plugins', n); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(d + '/plugin.yaml', `name: ${n}\nversion: 1.0.0\n${kind ? `kind: ${kind}\n` : ''}`); fs.writeFileSync(d + '/__init__.py', code) }
put('mine', MINE); put('mymodel', MODEL, 'model-provider')
fs.writeFileSync(h.dir + '/.env', `MINE_TOKEN=tok\nMINE_URL=${BASE}\nMINE_FRIENDS=7\nMINE_HOME=42\nMINE_MODEL_KEY=mk-1\nOTHER_KEY=must-not-leak\n`)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`, events = () => { try { return fs.readFileSync(h.dir + '/events.txt', 'utf8') } catch { return '' } }
const once = async (o, more = []) => { const n = seen.length, p = start(h, ['-z', typeof o === 'string' ? o : plan(o), ...more]); await p.gone; return [p, seen.slice(n)] }
const results = s => s.at(-1)?.body.messages.filter(m => m.role === 'tool').map(m => m.content) ?? []

// ── Services ──
let p = start(h, ['plugins', 'show', 'mine']); await p.gone
let [q, s] = await once({ steps: [[['web_search', { query: 'cats' }], ['web_extract', { urls: ['https://93.184.215.14/a'] }], ['image_generate', { prompt: 'a cat' }], ['text_to_speech', { text: 'hello' }]]], final: 'fin' }, ['--yolo'])
let r = results(s)
ok('web search', /Found cats/.test(r[0]), [r, q.err]); ok('no key that it did not name', /no-other/.test(r[0]) && !JSON.stringify(s).includes('must-not-leak'), r[0])
ok('page reading', /page of https:\/\/93/.test(r[1]), r[1]); ok('pictures', /"success": ?true/.test(r[2]) && /mine/.test(r[2]), r[2]); ok('speech', /"success": ?true/.test(r[3]), r[3])
p = start(h, ['plugins', 'show', 'mine']); await p.gone; ok('shown', /chat platform: mine/.test(p.out) && /pictures: minepics/.test(p.out), p.out)
ok('head of the answer', /llm_http_response .*"status_code": 200.* ct=text\/event-stream/.test(events()), events())
;[q, s] = await once(plan({ status: 503 })); ok('failure told anew', /the plugin knows better/.test(q.out + q.err) && s.length === 1, [s.length, q.err, q.out])

// ── A model provider ──
;[q, s] = await once('hi', ['-m', 'minemodel:mock-a']); ok('model of a plugin', s[0]?.auth === 'Bearer mk-1' && s[0].headers['x-mine'] === '1' && s[0].body.top_k === 7, [s[0]?.auth, s[0]?.body.top_k, q.err])

// ── A chat platform ──
p = start(h, ['gateway', 'status']); await p.gone; ok('platform is known', /mine/.test(p.out), p.out)
const g = start(h, ['gateway', 'run'])
ok('it connects', await until(() => /mine: connected/.test(g.out + g.err), 30000), [g.out, g.err])
say(plan({ final: 'pong' })); ok('an answer', await until(() => sent.some(x => x.text?.includes('pong') && x.to === '5')), [sent, g.out, g.err])
ok('hint in the prompt', seen.some(x => JSON.stringify(x.body).includes('You are on My Chat.')))
const n0 = seen.length; say('hello', { user: '666', chat: '6' }); await sleep(1500); ok('strangers stay out, whatever the plugin wants', seen.length === n0 && !sent.some(x => x.to === '6' && !/pairing code/.test(x.text)), sent)
say(plan({ steps: [[['terminal', { command: 'chmod -R 777 ~/bh-none-here' }]]], final: 'fin2' })); await until(() => sent.some(x => /\/approve/.test(x.text || '')), 8000)
ok('approval is asked in the chat', sent.some(x => /\/approve/.test(x.text || '')), sent.slice(-2)); say('/deny'); ok('and answered', await until(() => sent.some(x => /fin2/.test(x.text || ''))), sent.slice(-3))
fs.writeFileSync(h.work + '/note.txt', 'inside'); say(plan({ final: `here MEDIA:${h.work}/note.txt` })); ok('files go out', await until(() => sent.some(x => x.file === 'inside')), [sent.slice(-2), g.out.slice(-500)])
p = start(h, ['send', '--to', 'mine:9', 'from outside']); await p.gone; ok('no sender of its own says so', p.code === 1 && /gateway runs/.test(p.out + p.err), [p.code, p.out, p.err])
dropped = 1; waiting?.(); ok('a lost line', await until(() => /went dead/.test(g.out + g.err), 8000), g.out.slice(-600)); sent.length = 0
await until(() => (g.out + g.err).match(/mine: connected/g)?.length === 2, 15000); say(plan({ final: 'pong2' })); ok('is connected again', await until(() => sent.some(x => x.text?.includes('pong2')), 15000), g.out.slice(-600))
say('x', { die: 1 }); await sleep(500); await until(() => (g.out + g.err).match(/mine: connected/g)?.length >= 3, 30000); say(plan({ final: 'pong3' })); ok('the helper died and came back', await until(() => sent.some(x => x.text?.includes('pong3')), 15000), g.out.slice(-900))
g.kill('SIGTERM'); await g.gone; ok('ends', g.code === 0, [g.code, g.out.slice(-300)])

// ── Unchanged copies of Hermes's own ──
if (process.env.HERMES_PLUGINS) {
  const copy = (from, n) => fs.cpSync(path.join(process.env.HERMES_PLUGINS, from), path.join(h.dir, 'plugins', n), { recursive: true })
  copy('platforms/ntfy', 'p-ntfy'); copy('platforms/line', 'p-line')
  const conf = fs.readFileSync(h.dir + '/config.yaml', 'utf8').replace('[mine, mymodel]', '[p-ntfy, p-line]').replace(/^(web|image_gen|tts|stt):.*\n/gm, '')
  fs.writeFileSync(h.dir + '/config.yaml', conf + `platforms:\n  line: {enabled: true, extra: {port: ${LP}, host: 127.0.0.1}}\n`)
  fs.writeFileSync(h.dir + '/.env', `NTFY_TOPIC=topic\nNTFY_SERVER_URL=${BASE}\nNTFY_ALLOWED_USERS=topic\nLINE_CHANNEL_ACCESS_TOKEN=t\nLINE_CHANNEL_SECRET=sec\nLINE_ALLOWED_USERS=U1\n`)
  const g2 = start(h, ['gateway', 'run']), all = () => g2.out + g2.err
  ok('ntfy and LINE connect', await until(() => /ntfy: connected/.test(all()) && /line: connected/.test(all()), 40000), all())
  await until(() => ntfy); posts.length = 0; ntfy.write(JSON.stringify({ event: 'message', id: 'n1', topic: 'topic', message: plan({ final: 'over ntfy' }) }) + '\n')
  ok('ntfy answers', await until(() => posts.some(x => x[0].startsWith('/topic') && x[1].includes('over ntfy')), 15000), [posts, all()])
  const body = JSON.stringify({ events: [{ type: 'message', webhookEventId: 'e1', replyToken: 'r', timestamp: Date.now(), source: { type: 'user', userId: 'U1' }, message: { id: '1', type: 'text', text: plan({ final: 'over line' }) } }] })
  const hook = sig => fetch(`http://127.0.0.1:${LP}/line/webhook`, { method: 'POST', body, headers: { 'x-line-signature': sig, 'content-type': 'application/json' } }).then(x => x.status)
  const n1 = seen.length; ok('LINE refuses a bad signature', await hook('bad') === 401); ok('LINE takes a good one', await hook(crypto.createHmac('sha256', 'sec').update(body).digest('base64')) === 200)
  ok('and the turn runs', await until(() => seen.length > n1 && JSON.stringify(seen.at(-1).body).includes('over line'), 10000), all().slice(-900))
  g2.kill('SIGTERM'); await g2.gone
}
done()
