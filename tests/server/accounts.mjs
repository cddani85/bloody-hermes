// Account sign-ins against invented identity and model servers: device code, browser and code flows,
// renewal (also by many processes at once), tokens that end or are taken back in the middle of a run,
// used-up plans, sign-ins of other programs, and the calls of the desktop app. Nothing real is asked.
import { start, until, ok, done, sleep, socket, PORT, WIN } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import crypto from 'node:crypto'
const P = PORT + 1, S = `http://127.0.0.1:${P}`, CID = 'test-app-id'
const now = () => Math.floor(Date.now() / 1000), b64 = s => Buffer.from(s).toString('base64url')
let n = 0
const jwt = (o, life = 3600) => `${b64('{"alg":"none"}')}.${b64(JSON.stringify({ iat: now(), exp: now() + life, jti: ++n, ...o }))}.sig${n}aB3`
// What the identity server knows
const live = new Map(), fresh = new Map(), spent = new Set(), codes = new Map(), log = [], asked = []
let life = 3600, down = 0, slow = 0, limit = new Set(), refuse = new Set()
const claims = (id, who) => id === 'openai-codex' ? { sub: who, client_id: CID, email: `${who}@example.org`, 'https://api.openai.com/auth': { chatgpt_account_id: `ws-${who}`, chatgpt_data_residency: 'eu' } } : { sub: who, client_id: CID, scope: 'inference:invoke', email: `${who}@example.org` }
function mint(id, who, opaque) {
  const access = opaque ? `gho_${id}${++n}A1b2C3d4E5` : jwt(claims(id, who), life), refresh = `rt-${id}-${who}-${++n}-Xy9`
  live.set(access, { id, who }); fresh.set(refresh, { id, who })
  return { access_token: access, refresh_token: refresh, expires_in: life, token_type: 'Bearer', scope: 'inference:invoke' }
}
const begin = (id, who, more) => { const c = `dev-${++n}`; codes.set(c, { id, who, polls: 0, ...more }); return c }
let next = 'ann'
function renew(id, rt, client) {
  if (down) { down--; return [503, { error: 'server_error' }] }
  if (client !== CID) return [401, { error: 'invalid_client' }]
  // Every refresh token works once. A second use ends the whole sign-in, as the real servers do.
  if (spent.has(rt)) { for (const [k, v] of fresh) if (v.id === id) fresh.delete(k); return [400, { error: 'invalid_grant', error_description: 'refresh_token_reused' }] }
  const g = fresh.get(rt); if (!g) return [400, { error: 'invalid_grant' }]
  fresh.delete(rt); spent.add(rt)
  return [200, mint(id, g.who)]
}
function poll(f, code, key = 'authorization_pending') {
  const c = codes.get(code); if (!c) return [400, { error: 'expired_token' }]
  if (c.polls++ < (c.wait ?? 1)) return [400, { error: key }]
  if (c.deny) return [400, { error: 'access_denied' }]
  codes.delete(code); return [200, f(c)]
}
const sse = (r, evs) => { r.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of evs) r.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`); r.end() }
const text = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x.text || '').join('') : ''
const srv = http.createServer((q, r) => {
  const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
    const raw = Buffer.concat(b).toString(), u = new URL(q.url, S), p = u.pathname, bearer = (q.headers.authorization || '').replace('Bearer ', '')
    const f = Object.fromEntries(new URLSearchParams(raw)); let j = {}; try { j = JSON.parse(raw) } catch {}
    const say = (s, o, h = {}) => { r.writeHead(s, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)) }
    log.push({ p, f, j, h: q.headers, m: q.method })
    if (p.includes('token') && slow) await sleep(slow)
    // Nous Portal, xAI and GitHub: RFC 8628
    if (p === '/nous/api/oauth/device/code' || p === '/xai/device' || p === '/gh/login/device/code') {
      if (f.client_id !== CID) return say(401, { error: 'invalid_client' })
      const id = p.startsWith('/nous') ? 'nous' : p.startsWith('/xai') ? 'xai-oauth' : 'copilot', c = begin(id, next, { deny: next === 'mallory' })
      return say(200, { device_code: c, user_code: 'ABCD-1234', verification_uri: `${S}/page`, verification_uri_complete: `${S}/page?code=ABCD-1234`, expires_in: 600, interval: 1 })
    }
    if (p === '/xai/.well-known/openid-configuration') return say(200, { token_endpoint: `${S}/xai/tok/token`, device_authorization_endpoint: `${S}/xai/device`, authorization_endpoint: `${S}/xai/authorize` })
    if (p === '/nous/api/oauth/token' || p === '/xai/tok/token' || p === '/gh/login/oauth/access_token') {
      const id = p.startsWith('/nous') ? 'nous' : p.startsWith('/xai') ? 'xai-oauth' : 'copilot'
      if (f.grant_type === 'refresh_token') return say(...renew(id, id === 'nous' ? q.headers['x-nous-refresh-token'] : f.refresh_token, f.client_id))
      if (f.grant_type === 'authorization_code') return codes.get(f.code)?.challenge === crypto.createHash('sha256').update(f.code_verifier).digest('base64url') ? say(200, mint(id, 'ann')) : say(400, { error: 'invalid_grant' })
      const a = poll(c => id === 'copilot' ? { access_token: mint(id, c.who, true).access_token, token_type: 'bearer', scope: 'read:user' } : mint(id, c.who), f.device_code)
      // GitHub puts its errors into a 200.
      return say(id === 'copilot' ? 200 : a[0], a[1])
    }
    if (p === '/nous/api/oauth/account') return live.has(bearer) ? say(200, { user: { email: 'ann@example.org' }, organisation: { name: 'Ann Ltd' }, subscription: { plan: 'plus', credits_remaining: 12.5 }, paid_service_access: { allowed: true, paid_access: true, total_usable_credits: 20 } }) : say(401, { error: 'invalid_token' })
    // OpenAI's device flow and token address
    if (p === '/oai/api/accounts/deviceauth/usercode') return j.client_id === CID ? say(200, { user_code: 'WXYZ-9', device_auth_id: begin('openai-codex', next), interval: '1' }) : say(401, { error: { code: 'invalid_client', message: 'no' } })
    if (p === '/oai/api/accounts/deviceauth/token') { const c = codes.get(j.device_auth_id); if (!c || c.polls++ < 1) return say(403, {}); const v = 'v'.repeat(50); codes.set('ac-1', { who: c.who, v }); return say(200, { authorization_code: 'ac-1', code_verifier: v }) }
    if (p === '/oai/oauth/token') {
      if (f.grant_type === 'refresh_token') return say(...renew('openai-codex', f.refresh_token, f.client_id))
      const c = codes.get(f.code); codes.delete(f.code)
      return c && (c.v ? c.v === f.code_verifier && f.redirect_uri === `${S}/oai/deviceauth/callback` : c.challenge === crypto.createHash('sha256').update(f.code_verifier).digest('base64url')) ? say(200, mint('openai-codex', c.who)) : say(400, { error: 'invalid_grant' })
    }
    // MiniMax
    if (p === '/mm/oauth/code') return say(200, { user_code: begin('minimax-oauth', next, { challenge: f.code_challenge }), verification_uri: `${S}/page`, expired_in: Date.now() + 600000, interval: 1000, state: f.state })
    if (p === '/mm/oauth/token') {
      if (f.grant_type === 'refresh_token') { const [s, v] = renew('minimax-oauth', f.refresh_token, f.client_id); return say(s, s === 200 ? { status: 'success', access_token: v.access_token, refresh_token: v.refresh_token, expired_in: 900 } : v) }
      const c = codes.get(f.user_code); if (c.polls++ < 1) return say(200, { status: 'pending' })
      const t = mint('minimax-oauth', c.who); return say(200, { status: 'success', access_token: t.access_token, refresh_token: t.refresh_token, expired_in: 900 })
    }
    // OpenRouter
    if (p === '/or/api/v1/auth/keys') { const c = codes.get(j.code); return c && c.challenge === crypto.createHash('sha256').update(j.code_verifier).digest('base64url') ? (live.set('sk-or-v1-made-0123456789abcdef', { id: 'openrouter', who: 'ann' }), say(200, { key: 'sk-or-v1-made-0123456789abcdef' })) : say(403, { error: 'bad code' }) }
    // The models
    const who = live.get(bearer)
    if (p === '/backend/wham/usage') return say(200, { plan_type: 'plus', rate_limit: { primary_window: { used_percent: 40, limit_window_seconds: 18000, reset_at: now() + 7200 }, secondary_window: { used_percent: 5, limit_window_seconds: 604800, reset_at: now() + 90000 } } })
    if (q.method === 'GET') {
      if (p.startsWith('/backend/codex/models')) return say(200, { models: [{ slug: 'gpt-6-sol', context_window: 272000, visibility: 'list' }, { slug: 'secret-one', visibility: 'hide' }] })
      return say(200, { data: [{ id: 'm-one', context_length: 100000 }, { id: 'm-two' }] })
    }
    asked.push({ p, bearer, who: who?.who, h: q.headers, j })
    if (!who || refuse.has(who.who)) return say(401, { error: { message: 'token invalid', code: 'token_invalidated' } })
    if (limit.has(who.who)) return say(429, { error: { type: 'usage_limit_reached', message: 'The usage limit has been reached', resets_in_seconds: 7200 } })
    const items = j.messages || j.input || [], last = items.map(m => text(m.content) + (m.output || '')).join('\n')
    const steps = items.filter(m => m.role === 'assistant' && m.tool_calls || m.type === 'function_call').length
    const plan = /\[(\d) steps\]/.exec(last), call = plan && steps < +plan[1]
    if (call && /\[cut\]/.test(last)) live.delete(bearer) // the token ends while the tool runs
    if (p.endsWith('/responses')) {
      const item = call ? { type: 'function_call', call_id: `c${++n}`, name: 'terminal', arguments: '{"command":"echo step"}' } : { type: 'message', content: [{ type: 'output_text', text: `hello ${who.who}` }] }
      return sse(r, [...(call ? [] : [{ type: 'response.output_text.delta', delta: `hello ${who.who}` }]), { type: 'response.output_item.done', item }, { type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 5, output_tokens: 2 } } }])
    }
    if (p.endsWith('/messages')) return sse(r, [{ type: 'message_start', message: { usage: { input_tokens: 3 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `hello ${who.who}` } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } }, { type: 'message_stop' }])
    const d = call ? { tool_calls: [{ index: 0, id: `c${++n}`, type: 'function', function: { name: 'terminal', arguments: '{"command":"echo step"}' } }] } : { content: `hello ${who.who}` }
    sse(r, [{ choices: [{ index: 0, delta: d, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: call ? 'tool_calls' : 'stop' }] }, '[DONE]'])
  })
})
await new Promise(g => srv.listen(P, '127.0.0.1', g))

const WHERE = { BHERMES_NOUS_AUTH_URL: `${S}/nous`, NOUS_BASE_URL: `${S}/infer/v1`, BHERMES_OPENAI_CODEX_AUTH_URL: `${S}/oai`, BHERMES_CODEX_BASE_URL: `${S}/backend/codex`, BHERMES_XAI_OAUTH_AUTH_URL: `${S}/xai`, BHERMES_XAI_OAUTH_BASE_URL: `${S}/x/v1`, BHERMES_MINIMAX_OAUTH_AUTH_URL: `${S}/mm`, BHERMES_MINIMAX_OAUTH_BASE_URL: `${S}/m/anthropic`, BHERMES_COPILOT_AUTH_URL: `${S}/gh`, BHERMES_COPILOT_BASE_URL: `${S}/cop`, BHERMES_OPENROUTER_AUTH_URL: `${S}/or`, OPENROUTER_BASE_URL: `${S}/or/api/v1`, BHERMES_QWEN_OAUTH_BASE_URL: `${S}/q/v1` }
const IDS = ['nous', 'openai-codex', 'xai-oauth', 'minimax-oauth', 'copilot']
const house = (name, ids = IDS) => { const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `bh-${name}-`)), work = path.join(dir, 'work'); fs.mkdirSync(work); fs.writeFileSync(path.join(dir, 'config.yaml'), `model:\n  default: m-one\n  provider: nous\nauth:\n  client_ids: {${ids.map(i => `${i}: ${CID}`).join(', ')}}\ndisplay: {auto_title: false}\n`); return { dir, work } }
const run = async (h, args, env = {}) => { const p = start(h, args, { ...WHERE, ...env }); p.stdin.end(); await Promise.race([p.gone, sleep(40000)]); if (p.code === undefined) p.kill(); return { code: p.code, out: p.out, err: p.err, all: p.out + p.err } }
const say = (h, model, words = 'hi', env) => run(h, ['-z', words, '-m', model, '--yolo'], env)
const auth = h => JSON.parse(fs.readFileSync(path.join(h.dir, 'auth.json'), 'utf8')), rows = (h, id) => auth(h).credential_pool[id]
const count = (p, t = 'refresh_token') => log.filter(x => x.p === p && x.f.grant_type === t).length

// Without a client ID there is an explanation and nothing is asked
let h = house('acc', []), x = await run(h, ['auth', 'login', 'nous'])
ok('no client id: says what is missing and what works', x.code === 1 && /client ID/.test(x.all) && /BHERMES_NOUS_CLIENT_ID/.test(x.all) && /auth import/.test(x.all) && !log.length, x.all)
x = await run(h, ['auth', 'login', 'claude']); ok('claude subscriptions are refused', x.code === 1 && /API keys only/.test(x.all), x.all)
x = await say(h, 'openai-codex:gpt-6-sol'); ok('not signed in: says how', x.code !== 0 && /auth import/.test(x.all), x.all)

// Every device flow, and one answer with each
h = house('acc')
for (const [id, model] of [['nous', 'm-one'], ['openai-codex', 'gpt-6-sol'], ['xai-oauth', 'grok-5'], ['minimax-oauth', 'MiniMax-M3'], ['copilot', 'gpt-4.1']]) {
  x = await run(h, ['auth', 'login', id])
  ok(`${id}: signs in`, x.code === 0 && /Signed in/.test(x.all) && /http:\/\/127/.test(x.all), x.all)
  const a = asked.length; x = await say(h, `${id}:${model}`)
  ok(`${id}: answers`, x.out.trim() === 'hello ann', x)
  ok(`${id}: says our own name`, /^BloodyHermes/.test(asked[a]?.h['user-agent']), asked[a]?.h)
}
ok('files are private', WIN || (fs.statSync(path.join(h.dir, 'auth.json')).mode & 0o77) === 0)
const cx = asked.find(a => a.p === '/backend/codex/responses')
ok('chatgpt: workspace, place and our own originator', cx.h['chatgpt-account-id'] === 'ws-ann' && cx.h['x-openai-internal-codex-residency'] === 'eu' && cx.h.originator === 'bhermes' && cx.j.store === false && !('max_output_tokens' in cx.j), cx.h)
ok('copilot: a person asked', asked.find(a => a.p === '/cop/chat/completions')?.h['x-initiator'] === 'user')
x = await run(h, ['auth', 'status']); ok('status lists them without tokens', IDS.every(i => x.out.includes(i)) && /ann@example.org/.test(x.out) && !/eyJ|rt-/.test(x.out), x.out)
x = await run(h, ['auth', 'status', 'nous']); ok('nous: plan and credit', /plus/.test(x.out) && /\$12\.50/.test(x.out) && /Ann Ltd/.test(x.out), x.all)
x = await run(h, ['auth', 'status', 'codex']); ok('chatgpt: plan and limits', /Plan: plus/.test(x.out) && /5-hour limit: 40%/.test(x.out) && /Weekly limit/.test(x.out), x.all)
x = await run(h, ['model', 'list', 'openai-codex']); ok('chatgpt: its models, without hidden ones', /gpt-6-sol/.test(x.out) && !/secret-one/.test(x.out), x.all)
next = 'mallory'; x = await run(h, ['auth', 'login', 'nous']); ok('a refusal ends the wait', x.code === 1 && /refused/.test(x.all), x.all); next = 'ann'

// Browser flows: OpenRouter needs no client ID, and its key is an ordinary one
const visit = async (p, want) => { const url = (await until(() => new RegExp(`(${S}/${want}\\S+)`).exec(p.err + p.out)))?.[1]; return url && new URL(url) }
let p = start(house('or', []), ['auth', 'login', 'openrouter', '--no-open'], WHERE), u = await visit(p, 'or/auth')
codes.set('or-1', { challenge: u?.searchParams.get('code_challenge') })
let back = u?.searchParams.get('callback_url')
ok('openrouter: another path is not ours', (await fetch(new URL('/callback?code=evil', back))).status === 404)
await fetch(`${back}?code=or-1`); ok('openrouter: signs in', await p.gone === 0, p.out + p.err)
p = start(h, ['auth', 'login', 'codex', '--browser', '--no-open'], WHERE); u = await visit(p, 'oai/oauth/authorize')
ok('chatgpt in the browser: PKCE and state', u?.searchParams.get('redirect_uri') === 'http://localhost:1455/auth/callback' && u.searchParams.get('code_challenge_method') === 'S256', p.err)
codes.set('br-1', { who: 'ann', challenge: u?.searchParams.get('code_challenge') })
ok('chatgpt in the browser: a strange state is refused', (await fetch('http://127.0.0.1:1455/auth/callback?code=br-1&state=x')).status === 400)
await fetch(`http://127.0.0.1:1455/auth/callback?code=br-1&state=${u?.searchParams.get('state')}`)
ok('chatgpt in the browser: signs in and replaces the same account', await p.gone === 0 && rows(h, 'openai-codex').length === 1, p.err)

// Renewal before the end, once for many processes
h = house('renew'); life = 100; await run(h, ['auth', 'login', 'nous']); life = 3600; slow = 400
let c0 = count('/nous/api/oauth/token'), all = await Promise.all([1, 2, 3, 4, 5].map(() => say(h, 'nous:m-one')))
ok('five processes at once: all answer', all.every(y => y.out.trim() === 'hello ann'), all.map(y => y.all)); slow = 0
ok('five processes at once: one renewal', count('/nous/api/oauth/token') - c0 === 1, count('/nous/api/oauth/token') - c0)
ok('the refresh token is not in the form', log.filter(y => y.p === '/nous/api/oauth/token').every(y => !y.f.refresh_token))
// A token that the server ends in the middle of a run
let r0 = count('/nous/api/oauth/token'); x = await say(h, 'nous:m-one', '[2 steps] [cut]')
ok('ends in the middle of a run: renewed twice and answered', x.out.trim() === 'hello ann' && count('/nous/api/oauth/token') - r0 === 2, x)
// The sign-in server is away: the old token serves while it lasts
life = 100; await run(h, ['auth', 'login', 'nous']); life = 3600; down = 1; x = await say(h, 'nous:m-one')
ok('sign-in server away: the last minutes are used', x.out.trim() === 'hello ann', x); down = 0
// Taken back for good
const dead = rows(h, 'nous')[0]; live.clear(); fresh.clear(); x = await say(h, 'nous:m-one')
ok('taken back: says to sign in again, once', x.code !== 0 && /auth login nous/.test(x.all), x.all)
ok('taken back: no token is left', rows(h, 'nous')[0].last_status === 'dead' && !JSON.stringify(auth(h)).includes(dead.refresh_token) && !JSON.stringify(auth(h)).includes(dead.access_token))
x = await run(h, ['auth', 'login', 'nous']); ok('signing in again takes the old place', x.code === 0 && rows(h, 'nous').length === 1 && rows(h, 'nous')[0].last_status === 'ok', rows(h, 'nous'))

// Two accounts: the second one takes over when the plan of the first is used up
h = house('two'); await run(h, ['auth', 'login', 'codex', '--label', 'first']); next = 'bob'; await run(h, ['auth', 'login', 'codex']); next = 'ann'
ok('two accounts', rows(h, 'openai-codex').map(r => r.label).join() === 'first,bob@example.org', rows(h, 'openai-codex'))
limit.add('ann'); x = await say(h, 'openai-codex:gpt-6-sol', '[1 steps] go'); ok('used up: the next account answers', x.out.trim() === 'hello bob', x)
const rest = rows(h, 'openai-codex')[0].last_error_reset_at - now(); ok('used up: rests as long as the server said', rest > 7000 && rest <= 7200, rest)
const a0 = asked.length; await say(h, 'openai-codex:gpt-6-sol'); ok('used up: not asked again', asked.slice(a0).every(y => y.who === 'bob'))
limit.add('bob'); x = await say(h, 'openai-codex:gpt-6-sol'); ok('all used up: says when it starts over', x.code !== 0 && /starts over in/.test(x.all), x.all); limit.clear()
x = await run(h, ['auth', 'logout', 'codex', '2']); ok('logout of one account', x.code === 0 && rows(h, 'openai-codex').length === 1, x.all)
// A model address that was left behind never gets the token
fs.appendFileSync(path.join(h.dir, 'config.yaml'), ''); fs.writeFileSync(path.join(h.dir, 'config.yaml'), `model:\n  default: gpt-6-sol\n  provider: openai-codex\n  base_url: http://localhost:${P}/elsewhere\nauth: {client_ids: {openai-codex: ${CID}}}\n`)
await run(h, ['auth', 'reset', 'openai-codex']); const e0 = asked.length; await run(h, ['-z', 'hi']); ok('a token goes to its own provider only', asked.slice(e0).every(y => y.p.startsWith('/backend/')) && asked.length > e0, asked.slice(e0).map(y => y.p))

// Sign-ins of other programs
const HH = WIN ? 'hermes' : '.hermes'; h = house('import', []); const hd = path.join(h.dir, HH), put = (f, o) => { fs.mkdirSync(path.dirname(path.join(h.dir, f)), { recursive: true }); fs.writeFileSync(path.join(h.dir, f), typeof o === 'string' ? o : JSON.stringify(o)) }, get = f => JSON.parse(fs.readFileSync(path.join(h.dir, f)))
life = 60; const nt = mint('nous', 'ann'), ct = mint('openai-codex', 'cody'); life = 3600
put(HH + '/auth.json', { version: 1, active_provider: 'nous', keep: 1767225600.123456, providers: { nous: { ...nt, client_id: CID, portal_base_url: `${S}/nous`, obtained_at: new Date().toISOString(), expires_at: new Date(Date.now() + 60000).toISOString(), agent_key: nt.access_token }, other: { x: 1 } }, credential_pool: { nous: [{ id: 'h1', auth_type: 'oauth', source: 'device_code', access_token: nt.access_token, refresh_token: nt.refresh_token }] } })
put(HH + '/shared/nous_auth.json', { _schema: 1, ...nt, client_id: CID })
put('.codex/auth.json', { tokens: { access_token: ct.access_token, refresh_token: ct.refresh_token, id_token: 'x', account_id: 'ws-cody' }, last_refresh: 'z' })
const codexFile = fs.readFileSync(path.join(h.dir, '.codex/auth.json'), 'utf8')
put('.qwen/oauth_creds.json', { ...mint('qwen-oauth', 'quinn'), resource_url: 'portal.qwen.ai', expiry_date: Date.now() + 3600000 })
put('.config/gh/hosts.yml', 'github.com:\n  user: ann\n'); const gh = mint('copilot', 'ghann', true).access_token; put('bin/gh', `#!/bin/sh\n[ "$1 $2" = "auth token" ] && echo ${gh}\n`); fs.chmodSync(path.join(h.dir, 'bin/gh'), 0o755)
const E = { PATH: `${path.join(h.dir, 'bin')}${path.delimiter}${process.env.PATH}`, ...(WIN ? { LOCALAPPDATA: h.dir } : {}) }
x = await run(h, ['auth', 'import'], E); ok('import: lists and changes nothing unasked', ['hermes', 'codex', 'qwen', 'gh'].every(k => x.out.includes(k)) && !fs.existsSync(path.join(h.dir, 'auth.json')), x.out)
x = await run(h, ['auth', 'import', 'all'], E); ok('import: all', x.code === 0, x.all)
ok('import: keeps no copy of a token', !/eyJ|"rt-|gho_/.test(JSON.stringify(auth(h))))
const two = await Promise.all([say(h, 'nous:m-one', 'hi', E), say(h, 'nous:m-one', 'hi', E)])
ok('hermes: answers', two.every(y => y.out.trim() === 'hello ann'), two)
let hf = get(HH + '/auth.json'), st = hf.providers.nous, sh = get(HH + '/shared/nous_auth.json')
ok('hermes: its file has the new tokens everywhere', fresh.has(st.refresh_token) && st.access_token !== nt.access_token && st.agent_key === st.access_token && hf.credential_pool.nous[0].refresh_token === st.refresh_token && sh.refresh_token === st.refresh_token && Date.parse(st.expires_at) > Date.now() + 3e6, hf)
ok('hermes: the rest of its file is as it was', hf.providers.other.x === 1 && hf.active_provider === 'nous' && /1767225600\.123456/.test(fs.readFileSync(path.join(hd, 'auth.json'), 'utf8')) && (WIN || (fs.statSync(path.join(hd, 'auth.json')).mode & 0o77) === 0))
// Hermes renewed in another profile: only the shared file has the newest tokens
const nw = mint('nous', 'ann'); spent.add(st.refresh_token); fresh.delete(st.refresh_token); live.delete(st.access_token)
put(HH + '/auth.json', { ...hf, providers: { ...hf.providers, nous: { ...st, access_token: jwt(claims('nous', 'ann'), 30), obtained_at: undefined, expires_at: undefined } } }); put(HH + '/shared/nous_auth.json', { ...sh, ...nw })
x = await say(h, 'nous:m-one', 'hi', E); ok('hermes: the newer shared token is used, the spent one never sent', x.out.trim() === 'hello ann' && get(HH + '/auth.json').providers.nous.refresh_token === nw.refresh_token, x)
x = await say(h, 'openai-codex:gpt-6-sol', 'hi', E); ok('codex: Codex CLI\'s sign-in answers', x.out.trim() === 'hello cody' || /ended/.test(x.all), x)
live.delete(ct.access_token); x = await say(h, 'openai-codex:gpt-6-sol', 'hi', E)
ok('codex: when refused, the user starts Codex; its file is untouched', /Start Codex CLI/.test(x.all) && fs.readFileSync(path.join(h.dir, '.codex/auth.json'), 'utf8') === codexFile && fresh.has(ct.refresh_token), x.all)
x = await say(h, 'copilot:gpt-4.1', 'hi', E); if (WIN) console.log('not checked on Windows: the sign-in of the GitHub CLI, whose stand-in is a shell script'); else ok('gh: the GitHub CLI\'s sign-in answers', x.out.trim() === 'hello ghann', x)
x = await say(h, 'qwen-oauth:qwen-max', 'hi', E); ok('qwen: its sign-in answers', x.out.trim() === 'hello quinn', x)
x = await run(h, ['auth', 'logout', 'nous'], E); ok('logout leaves the other program signed in', x.code === 0 && get(HH + '/auth.json').providers.nous.refresh_token === nw.refresh_token && /stays signed in/.test(x.all), x.all)

// The desktop app
h = house('desk'); const T = 'test-token-0123456789', s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { ...WHERE, HERMES_DASHBOARD_SESSION_TOKEN: T })
const port = (await until(() => /READY port=(\d+)/.exec(s.out)))?.[1], R = async (m, q, b) => { const r = await fetch(`http://127.0.0.1:${port}/api/providers/oauth${q}`, { method: m, headers: { 'x-hermes-session-token': T, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return Object.assign(await r.json().catch(() => ({})), { http: r.status }) }
const ws = await socket(`ws://127.0.0.1:${port}/api/ws?token=${T}`); await ws.event('gateway.ready')
let l = await R('GET', ''); ok('app: the list', l.providers?.find(y => y.id === 'nous')?.flow === 'device_code' && l.providers.find(y => y.id === 'openrouter').flow === 'pkce' && l.providers.every(y => !y.status.logged_in), l)
let g = await R('POST', '/nous/start', {}); ok('app: start', g.user_code === 'ABCD-1234' && g.flow === 'device_code' && g.session_id, g)
const polls = async id => { let y; for (let i = 0; i < 40; i++) { y = await R('GET', `/${id}/poll/${g.session_id}`); if (y.status !== 'pending') break; await sleep(150) } return y }
let y = await polls('nous'); ok('app: approved', y.status === 'approved' && y.account_email === 'ann@example.org', y)
ok('app: everyone hears of it', (await ws.event('provider.auth.changed'))?.payload.status === 'healthy')
l = await R('GET', ''); const card = l.providers.find(z => z.id === 'nous'); ok('app: signed in, token hidden', card.status.logged_in && !/eyJ/.test(JSON.stringify(l)) && !/rt-/.test(JSON.stringify(l)), card)
y = await R('GET', '/nous/accounts'); ok('app: accounts', y.accounts?.length === 1 && y.accounts[0].state === 'active', y)
g = await R('POST', '/openrouter/start', {}); u = new URL(g.auth_url); codes.set('or-2', { challenge: u.searchParams.get('code_challenge') })
y = await R('POST', '/openrouter/submit', { session_id: g.session_id, code: 'wrong' }); ok('app: a wrong code', y.ok === false && y.status === 'error', y)
g = await R('POST', '/openrouter/start', {}); codes.set('or-2', { challenge: new URL(g.auth_url).searchParams.get('code_challenge') }); y = await R('POST', '/openrouter/submit', { session_id: g.session_id, code: 'or-2' }); ok('app: a pasted code', y.ok === true && y.status === 'approved', y)
g = await R('POST', '/openai-codex/start', {}); await R('DELETE', `/sessions/${g.session_id}`); ok('app: cancelled', (await R('GET', `/openai-codex/poll/${g.session_id}`)).http === 404)
y = await ws.call('provider.auth.status', {}); ok('app: health', y.providers.find(z => z.provider === 'nous')?.status === 'healthy', y)
// Another profile borrows the sign-in and never holds its tokens
const pr = await fetch(`http://127.0.0.1:${port}/api/profiles`, { method: 'POST', headers: { 'x-hermes-session-token': T, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'side' }) })
const sf = fs.readFileSync(path.join(h.dir, 'profiles/side/auth.json'), 'utf8'); ok('profile: borrows the sign-in', pr.status === 200 && /"own:/.test(sf) && !/eyJ|"rt-/.test(sf), sf)
x = await run(h, ['-p', 'side', '-z', 'hi', '-m', 'nous:m-one']); ok('profile: answers with it', x.out.trim() === 'hello ann', x)
p = start(h, ['proxy', 'start', '--port', String(PORT + 2)], WHERE); await until(async () => { try { return (await fetch(`http://127.0.0.1:${PORT + 2}/health`)).status } catch { } })
const pt = fs.readFileSync(path.join(h.dir, 'proxy_token'), 'utf8').trim(), px = await (await fetch(`http://127.0.0.1:${PORT + 2}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${pt}` }, body: JSON.stringify({ model: 'm-one', messages: [{ role: 'user', content: 'hi' }] }) })).text()
ok('proxy: adds the token of the account', /hello ann/.test(px), px + p.err); p.kill()
live.clear(); fresh.clear(); life = 3600; { const a = auth(h); a.credential_pool.nous[0].access_token = jwt(claims('nous', 'ann'), -10); delete a.credential_pool.nous[0].obtained_at; fs.writeFileSync(path.join(h.dir, 'auth.json'), JSON.stringify(a)) }
y = await ws.call('provider.auth.refresh', { provider: 'nous' }); ok('app: a sign-in that is gone is stale', y.health.status === 'stale', y)
y = await R('DELETE', '/nous'); ok('app: disconnect', y.ok && !rows(h, 'nous').length, y); ok('app: nothing to disconnect', (await R('DELETE', '/nous')).http === 409)
// Nothing that was logged holds a token
const logs = fs.readdirSync(h.dir, { recursive: true }).map(String).filter(f => !f.endsWith('auth.json') && fs.statSync(path.join(h.dir, f)).isFile()).filter(f => /eyJ[\w-]{20}|rt-nous|sk-or-v1-made/.test(fs.readFileSync(path.join(h.dir, f), 'latin1')))
ok('no token in any other file', !logs.length, logs)
s.kill(); srv.close(); done()
