// A ChatGPT plan through Codex, with a stand-in for Codex's program and for the servers: nothing
// real is asked. On Windows the stand-in lies there as npm leaves it, as a batch file.
import { start, ok, done, sleep, until, socket, base, plain, WIN, PORT } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
const P = PORT + 1, S = `http://127.0.0.1:${P}`, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = () => Math.floor(Date.now() / 1000)
const jwt = (who, life) => `${b64({ alg: 'none' })}.${b64({ exp: now() + life, iat: now(), email: who + '@example.org', jti: Math.random(), 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-' + who } })}.x`
let visited = 0, asked = [], refused = ''
const srv = http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => {
  const p = q.url, say = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }, key = (q.headers.authorization || '').slice(7)
  if (p.startsWith('/authorize')) { visited++; return say(200, {}) }
  if (p.startsWith('/visited')) return say(visited ? 200 : 404, {})
  if (p.startsWith('/models')) return say(200, { models: /client_version=99/.test(p) ? [{ slug: 'gpt-6.2-sol', context_window: 272000, visibility: 'list' }, { slug: 'gpt-6-sol', context_window: 272000, visibility: 'list' }] : [{ slug: 'gpt-old' }] })
  if (p.startsWith('/responses')) {
    const j = JSON.parse(Buffer.concat(b)); asked.push({ key, model: j.model, h: q.headers }); if (key === refused) return say(401, { error: { message: 'token_invalidated' } })
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const id = 'r1', item = { type: 'message', id: 'm1', role: 'assistant', content: [{ type: 'output_text', text: 'hello from the plan' }] }
    for (const e of [{ type: 'response.created', response: { id } }, { type: 'response.output_text.delta', delta: 'hello from the plan', item_id: 'm1', output_index: 0, content_index: 0 }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id, status: 'completed', output: [item], usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 } } }]) r.write(`data: ${JSON.stringify(e)}\n\n`)
    return r.end() }
  say(404, {})
}) }).listen(P, '127.0.0.1')
const house = name => { const dir = plain(fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `bh-${name}-`)))), work = dir + '/work'; fs.mkdirSync(work); fs.mkdirSync(dir + '/empty'); fs.writeFileSync(dir + '/config.yaml', 'approvals:\n  mode: manual\n'); return { dir, work } }
const FAKE = `#!/usr/bin/env node
const fs = require('fs'), http = require('http'), home = process.env.CODEX_HOME || require('path').join(process.env.USERPROFILE || process.env.HOME, '.codex'), f = home + '/auth.json'
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = (who, life) => b64({ alg: 'none' }) + '.' + b64({ exp: Math.floor(Date.now() / 1000) + life, email: who + '@example.org', jti: Math.random(), 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-' + who } }) + '.x'
const put = (who, rt) => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ auth_mode: 'chatgpt', tokens: { access_token: jwt(who, 3600), refresh_token: rt, id_token: 'x', account_id: 'ws-' + who } })) }
const seen = l => fs.appendFileSync(home + '/seen.txt', l + '\\n'); const mode = fs.existsSync(home + '/mode') ? fs.readFileSync(home + '/mode', 'utf8') : ''
fs.mkdirSync(home, { recursive: true }); seen(process.argv.slice(2).join(' ') + ' keys:' + Object.keys(process.env).filter(k => /SECRET|API_KEY/.test(k)))
if (process.argv[2] === 'login') {
  console.error('Starting local login server on http://localhost:1455.\\nIf your browser did not open, navigate to this URL to authenticate:\\n\\n${S}/authorize?x=1&y=2\\n')
  if (mode === 'fails') { console.error('Error logging in: access was denied'); process.exit(1) }
  const t = setInterval(() => http.get('${S}/visited', r => { r.resume(); if (r.statusCode === 200) { clearInterval(t); if (mode !== 'keyring') put('ann', 'rt-1'); console.error('Successfully logged in'); setTimeout(() => process.exit(0), 200) } }), 200)
} else if (process.argv[2] === 'app-server') {
  let b = ''; process.stdin.on('data', d => { b += d; for (let i; (i = b.indexOf('\\n')) >= 0; b = b.slice(i + 1)) { const m = JSON.parse(b.slice(0, i)); if (m.method === 'account/read') { const v = JSON.parse(fs.readFileSync(f)), old = JSON.parse(Buffer.from(v.tokens.access_token.split('.')[1], 'base64url')).exp * 1000 < Date.now(); seen('read ' + m.params.refreshToken); if (mode !== 'offline' && (old || m.params.refreshToken)) put('ann', 'rt-2') } if (m.id) console.log(JSON.stringify({ id: m.id, result: {} })) } })
  process.stdin.on('end', () => process.exit(0))
}
`
function codex(h) {   // puts the program there and answers the PATH that has it
  const bin = h.dir + '/npm', js = bin + '/node_modules/@openai/codex/bin/codex.js'; fs.mkdirSync(path.dirname(js), { recursive: true }); fs.writeFileSync(js, FAKE, { mode: 0o755 })
  if (WIN) fs.writeFileSync(bin + '/codex.cmd', '@ECHO off\r\nexit 9\r\n'); else fs.symlinkSync(js, bin + '/codex')
  return { PATH: bin + path.delimiter + process.env.PATH }
}
const env = more => ({ BHERMES_CODEX_BASE_URL: S, MY_SECRET: 'x', OPENROUTER_API_KEY: '', ...more }), have = path.dirname(process.execPath)
const bare = { PATH: WIN ? `${have};${process.env.PATH.split(';').filter(d => !fs.existsSync(path.join(d, 'codex.cmd')) && !fs.existsSync(path.join(d, 'codex.exe'))).join(';')}` : `${have}:/usr/bin:/bin` }
async function app(h, e, f) {
  const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: 'test-token-0123456789', ...e })
  const port = await until(() => /READY port=(\d+)/.exec(s.out)?.[1], 20000); if (!port) { ok('serve starts', false, s.out + s.err); return }
  const R = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: m, headers: { 'x-hermes-session-token': 'test-token-0123456789', authorization: 'Bearer test-token-0123456789', 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { http: r.status, ...await r.json().catch(() => ({})) } }
  R.card = async () => (await R('GET', '/api/providers/oauth')).providers.find(p => p.id === 'openai-codex')
  R.begin = () => R('POST', '/api/providers/oauth/openai-codex/start', {}); R.poll = id => R('GET', `/api/providers/oauth/openai-codex/poll/${id}`)
  R.end = async id => { let x; await until(async () => (x = await R.poll(id)).status !== 'pending', 25000); return x }
  try { await f(R) } finally { s.kill(); await s.gone }
}
const run = async (h, a, e) => { const p = start(h, a, e); await Promise.race([p.gone, sleep(60000)]); return { code: p.code, all: p.out + p.err, out: p.out } }
const clean = h => { try { fs.rmSync(h.dir, { recursive: true, force: true, maxRetries: 5 }) } catch (e) { console.log('left behind:', e.message) } }

let h = house('codex'), e = env(bare)
await app(h, e, async R => {
  const c = await R.card(); ok('no Codex: the card says so', c.cli_missing && /not on this computer/.test(c.subtitle) && c.sign_in_label === 'Use my ChatGPT plan', c)
  const x = await R.begin(); ok('no Codex: how to get it', x.http === 400 && /npm install -g @openai\/codex/.test(x.detail), x)
})
e = env(codex(h))
await app(h, e, async R => {
  ok('signed out: the card says what comes', /opens the sign-in page/.test((await R.card()).subtitle), await R.card())
  let x = await R.begin(); ok('login begins', x.flow === 'cli_login' && /browser/.test(x.cli_message), x)
  let y; await until(async () => (y = await R.poll(x.session_id)).page_url || y.status !== 'pending', 20000); ok('login: waits, and names the page', y.status === 'pending' && y.page_url === `${S}/authorize?x=1&y=2`, y)
  ok('login: cancelled', (await R('DELETE', `/api/providers/oauth/sessions/${x.session_id}`)).ok); await sleep(1000)
  x = await R.begin(); await until(async () => (await R.poll(x.session_id)).page_url, 20000); await fetch(S + '/authorize'); y = await R.end(x.session_id); ok('login: goes on by itself', y.status === 'approved' && y.account_email === 'ann@example.org', y)
  const c = await R.card(); ok('connected', c.status.logged_in && c.status.account_email === 'ann@example.org', c)
  const o = await R('GET', '/api/model/options?include_unconfigured=1'); ok('the newest models of the plan', JSON.stringify(o).includes('gpt-6.2-sol') && !JSON.stringify(o).includes('gpt-old'), JSON.stringify(o).slice(0, 500))
})
const file = h.dir + '/.codex/auth.json', text = () => fs.readFileSync(file, 'utf8'), before = text(), log = () => fs.readFileSync(h.dir + '/.codex/seen.txt', 'utf8')
ok('Codex sees none of our keys', !/MY_SECRET/.test(log()), log()); ok('no token is copied', !fs.readFileSync(h.dir + '/auth.json', 'utf8').includes('rt-1'))
let x = await run(h, ['model', 'set', 'gpt-6.2-sol', '--provider', 'openai-codex'], e); ok('the model is chosen', x.code === 0, x)
x = await run(h, ['-z', 'hi'], e); ok('the plan answers', /hello from the plan/.test(x.out) && asked.at(-1).model === 'gpt-6.2-sol' && asked.at(-1).h['chatgpt-account-id'] === 'ws-ann' && !/codex/i.test(asked.at(-1).h.originator + asked.at(-1).h['user-agent']), [x, asked.at(-1)?.h]); ok('its file is as it was', text() === before)
// A token that has run out, and one that is refused before its time
const old = () => { const v = JSON.parse(text()); v.tokens.access_token = jwt('ann', -100); fs.writeFileSync(file, JSON.stringify(v)) }
old(); x = await run(h, ['auth', 'status'], e); ok('ended: not shown as lost', /signed in, kept by Codex CLI, renewed by Codex/.test(x.out), x)
const many = await Promise.all([1, 2, 3].map(() => run(h, ['-z', 'hi'], e))); ok('ended: Codex renews, once for all', many.every(x => /hello from the plan/.test(x.out)) && text().includes('rt-2') && log().split('read ').length === 2, [many, log()])
refused = JSON.parse(text()).tokens.access_token; x = await run(h, ['-z', 'hi'], e); ok('refused: Codex renews when asked', /hello from the plan/.test(x.out) && /read true/.test(log()), [x, log()]); refused = ''
old(); fs.writeFileSync(h.dir + '/.codex/mode', 'offline'); x = await run(h, ['-z', 'hi'], e); ok('not renewed: says what to do', x.code !== 0 && /Start Codex CLI/.test(x.all), x)
clean(h)
// What cannot be used says why
for (const [name, put, want] of [['an API key', d => fs.writeFileSync(d + '/auth.json', '{"auth_mode":"apikey","OPENAI_API_KEY":"sk-x"}'), /API key and not/], ['the store of the system', d => fs.writeFileSync(d + '/config.toml', 'cli_auth_credentials_store = "keyring"\n'), /cli_auth_credentials_store = "file"/]]) {
  h = house('codexno'); e = env(codex(h)); fs.mkdirSync(h.dir + '/.codex'); put(h.dir + '/.codex'); await app(h, e, async R => { const x = await R.begin(); ok(name + ': explained', x.http === 400 && want.test(x.detail), x) }); clean(h)
}
visited = 1
for (const [mode, want] of [['keyring', /password store/], ['fails', /access was denied/]]) { h = house('codexbad'); e = env(codex(h)); fs.mkdirSync(h.dir + '/.codex'); fs.writeFileSync(h.dir + '/.codex/mode', mode); await app(h, e, async R => { const x = await R.end((await R.begin()).session_id); ok(mode + ': explained after the login', x.status === 'error' && want.test(x.error_message), x) }); clean(h) }
// Only the app of Codex: no program, but its folder. The person signs in there.
h = house('codexapp'); e = env(bare); fs.mkdirSync(h.dir + '/.codex')
await app(h, e, async R => { const x = await R.begin(); ok('the app of Codex: asks to sign in there', /Open Codex/.test(x.cli_message), x); await sleep(1500); ok('it waits', (await R.poll(x.session_id)).status === 'pending'); fs.writeFileSync(h.dir + '/.codex/auth.json', JSON.stringify({ tokens: { access_token: jwt('bob', 3600), refresh_token: 'r' } })); const y = await R.end(x.session_id); ok('it goes on by itself', y.status === 'approved' && y.account_email === 'bob@example.org', y) })
clean(h)
// In the terminal, already signed in, in a place of its own
h = house('codexcli'); e = env({ ...codex(h), CODEX_HOME: h.dir + '/my codex' }); fs.mkdirSync(h.dir + '/my codex'); fs.writeFileSync(h.dir + '/my codex/auth.json', JSON.stringify({ tokens: { access_token: jwt('eve', 3600), refresh_token: 'r' } }))
x = await run(h, ['auth', 'codex'], e); ok('terminal: one command', x.code === 0 && /connected \(eve@example.org\)/.test(x.out), x); clean(h)
srv.close(); srv.closeAllConnections(); done()
