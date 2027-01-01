// A ChatGPT plan through Codex, with a stand-in for Codex's program and for the servers: nothing
// real is asked.
import { start, ok, done, sleep, until, socket, plain, WIN, PORT } from './lib.mjs'
import { jwt, plan, servers, codex } from './plan.mjs'
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
const P = PORT + 1, S = `http://127.0.0.1:${P}`
const srv = servers(P)
const house = name => { const dir = plain(fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `bh-${name}-`)))), work = dir + '/work'; fs.mkdirSync(work); fs.mkdirSync(dir + '/empty'); fs.writeFileSync(dir + '/config.yaml', 'approvals:\n  mode: manual\n'); return { dir, work } }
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
e = env(codex(h, P))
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
x = await run(h, ['-z', 'hi'], e); ok('the plan answers', /hello from the plan/.test(x.out) && plan.asked.at(-1).model === 'gpt-6.2-sol' && plan.asked.at(-1).h['chatgpt-account-id'] === 'ws-ann' && !/codex/i.test(plan.asked.at(-1).h.originator + plan.asked.at(-1).h['user-agent']), [x, plan.asked.at(-1)?.h]); ok('its file is as it was', text() === before)
// A token that has run out, and one that is refused before its time
const old = () => { const v = JSON.parse(text()); v.tokens.access_token = jwt('ann', -100); fs.writeFileSync(file, JSON.stringify(v)) }
old(); x = await run(h, ['auth', 'status'], e); ok('ended: not shown as lost', /signed in, kept by Codex CLI, renewed by Codex/.test(x.out), x)
const many = await Promise.all([1, 2, 3].map(() => run(h, ['-z', 'hi'], e))); ok('ended: Codex renews, once for all', many.every(x => /hello from the plan/.test(x.out)) && text().includes('rt-2') && log().split('read ').length === 2, [many, log()])
plan.refused = JSON.parse(text()).tokens.access_token; x = await run(h, ['-z', 'hi'], e); ok('refused: Codex renews when asked', /hello from the plan/.test(x.out) && /read true/.test(log()), [x, log()]); plan.refused = ''
old(); fs.writeFileSync(h.dir + '/.codex/mode', 'offline'); x = await run(h, ['-z', 'hi'], e); ok('not renewed: says what to do', x.code !== 0 && /Start Codex CLI/.test(x.all), x)
clean(h)
// What cannot be used says why
for (const [name, put, want] of [['an API key', d => fs.writeFileSync(d + '/auth.json', '{"auth_mode":"apikey","OPENAI_API_KEY":"sk-x"}'), /API key and not/], ['the store of the system', d => fs.writeFileSync(d + '/config.toml', 'cli_auth_credentials_store = "keyring"\n'), /cli_auth_credentials_store = "file"/]]) {
  h = house('codexno'); e = env(codex(h, P)); fs.mkdirSync(h.dir + '/.codex'); put(h.dir + '/.codex'); await app(h, e, async R => { const x = await R.begin(); ok(name + ': explained', x.http === 400 && want.test(x.detail), x) }); clean(h)
}
plan.visited = 1
for (const [mode, want] of [['keyring', /password store/], ['fails', /access was denied/]]) { h = house('codexbad'); e = env(codex(h, P)); fs.mkdirSync(h.dir + '/.codex'); fs.writeFileSync(h.dir + '/.codex/mode', mode); await app(h, e, async R => { const x = await R.end((await R.begin()).session_id); ok(mode + ': explained after the login', x.status === 'error' && want.test(x.error_message), x) }); clean(h) }
// Only the app of Codex: no program, but its folder. The person signs in there.
h = house('codexapp'); e = env(bare); fs.mkdirSync(h.dir + '/.codex')
await app(h, e, async R => { const x = await R.begin(); ok('the app of Codex: asks to sign in there', /Open Codex/.test(x.cli_message), x); await sleep(1500); ok('it waits', (await R.poll(x.session_id)).status === 'pending'); fs.writeFileSync(h.dir + '/.codex/auth.json', JSON.stringify({ tokens: { access_token: jwt('bob', 3600), refresh_token: 'r' } })); const y = await R.end(x.session_id); ok('it goes on by itself', y.status === 'approved' && y.account_email === 'bob@example.org', y) })
clean(h)
// In the terminal, already signed in, in a place of its own
h = house('codexcli'); e = env({ ...codex(h, P), CODEX_HOME: h.dir + '/my codex' }); fs.mkdirSync(h.dir + '/my codex'); fs.writeFileSync(h.dir + '/my codex/auth.json', JSON.stringify({ tokens: { access_token: jwt('eve', 3600), refresh_token: 'r' } }))
x = await run(h, ['auth', 'codex'], e); ok('terminal: one command', x.code === 0 && /connected \(eve@example.org\)/.test(x.out), x); clean(h)
srv.close(); srv.closeAllConnections(); done()
