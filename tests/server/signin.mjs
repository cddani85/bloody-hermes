// The desktop app's sign-in with provider accounts, against a scripted stand-in for the account calls.
// Everything else the app asks goes on to a real `bhermes serve`.
//   BHERMES=… PORT=18960 [OUT=folder for pictures] [ONLY=name] node tests/server/signin.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { PORT, ok, done, model, home, start, until, WIN } from './lib.mjs'
const TOKEN = 'test-token-0123456789', APP = process.env.DESKTOP || fileURLToPath(new URL('../../desktop/bhermes-desktop', import.meta.url))

// ── The stand-in ──
let accounts, asked, polls, never = false
const provider = (id, name, flow, more = {}) => ({ id, name, flow, cli_command: `bhermes auth login ${id}`, docs_url: 'https://example.com/docs', disconnectable: true, disconnect_hint: null, disconnect_command: null, status: { logged_in: false }, ...more })
function reset() {
  asked = []; polls = 0
  accounts = [provider('nous', 'Nous Portal', 'device_code'), provider('anthropic', 'Claude subscription', 'pkce'), provider('qwen-oauth', 'Qwen Code', 'external', { cli_command: 'qwen login', status: { logged_in: false, error: 'It needs its own program.' } }), provider('dead', 'Broken Inc', 'device_code', { status: { logged_in: false, error: 'The sign-in was withdrawn. Sign in again.' } }), provider('slow', 'Refusing Inc', 'device_code')]
}
const people = { nous: [{ id: 'e1', label: 'ann@example.com', state: 'active', reset_at: null, can_sign_in: false }, { id: 'e2', label: 'bob@example.com', state: 'rate_limited', reset_at: Math.floor(Date.now() / 1000) + 4000, can_sign_in: false }, { id: 'e3', label: 'old@example.com', state: 'signed_out', reset_at: null, can_sign_in: true }] }
function answer(method, route, body) {
  const [p, query] = route.split('?'); const rest = p.slice('/api/providers/oauth'.length).split('/').filter(Boolean)
  asked.push({ method, path: rest.join('/'), query, body })
  const find = id => accounts.find(a => a.id === id)
  if (!rest.length) return [200, { providers: accounts }]
  if (rest[0] === 'sessions') return [200, { ok: true }]
  const a = find(rest[0]); if (!a) return [404, { detail: 'Unknown provider' }]
  if (rest[1] === 'start') {
    if (a.id === 'dead') return [502, { detail: 'The provider did not answer.' }]
    return [200, a.flow === 'pkce' ? { session_id: 's2', flow: 'pkce', auth_url: 'http://127.0.0.1:9/authorize', expires_in: 600 } : { session_id: 's1', flow: 'device_code', user_code: 'WXYZ-1234', verification_url: 'http://127.0.0.1:9/device', expires_in: 600, poll_interval: 1 }]
  }
  if (rest[1] === 'poll') {
    polls++
    if (a.flow === 'pkce') return [200, { status: 'pending' }]
    if (a.id === 'slow') return [200, { status: 'denied', error_message: 'You said no on the page.' }]
    if (polls < 4 || never) return [200, { status: 'pending' }]
    a.status = { logged_in: true, account_email: 'ann@example.com' }; return [200, { status: 'approved', account_email: 'ann@example.com', model: 'hermes-4' }]
  }
  if (rest[1] === 'submit') { if (body.code !== 'good#code') return [200, { ok: false, status: 'pending', message: 'That code is not right.' }]; a.status = { logged_in: true, source_label: 'bhermes' }; return [200, { ok: true, status: 'approved' }] }
  if (rest[1] === 'accounts' && method === 'GET') return [200, { provider: a.id, accounts: people[a.id] || [] }]
  if (rest[1] === 'accounts') { people[a.id] = people[a.id].filter(x => x.id !== rest[2]); return [200, { ok: true }] }
  if (method === 'DELETE') { a.status = { logged_in: false }; return [200, { ok: true, revoked: false, revoke_error: 'timeout' }] }
  return [404, { detail: 'No such call' }]
}

// ── Between the app and the server: one WebSocket in, one out ──
function frame(text) { const b = Buffer.from(text); const h = b.length < 126 ? Buffer.from([0x81, b.length]) : b.length < 65536 ? Buffer.from([0x81, 126, b.length >> 8, b.length & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(b.length), 2); return x })(); return Buffer.concat([h, b]) }
function bridge(port, url) {
  const s = http.createServer((q, r) => { r.statusCode = 404; r.end() })
  s.on('upgrade', (q, sock) => {
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`)
    const up = new WebSocket(url), held = []; let buf = Buffer.alloc(0), parts = []
    up.onopen = () => { for (const x of held.splice(0)) up.send(x) }; up.onmessage = e => sock.write(frame(e.data)); up.onclose = () => sock.end()
    const line = t => {
      const m = JSON.parse(t)
      if (m.method === 'rest.call' && m.params.path.startsWith('/api/providers/oauth')) { const [status, body] = answer(m.params.method, m.params.path, m.params.body); return sock.write(frame(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { status, body } }))) }
      if (up.readyState === 1) up.send(t); else held.push(t)
    }
    sock.on('data', d => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        if (buf.length < 2) return
        let n = buf[1] & 127, at = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4 } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10 }
        if (buf.length < at + 4 + n) return
        const op = buf[0] & 15, mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3]
        const last = buf[0] & 128; buf = buf.subarray(at + 4 + n)
        if (op === 8) { up.close(); sock.end(); return }
        if (op === 9) { sock.write(Buffer.from([0x8a, 0])); continue }
        if (op < 3) { parts.push(body); if (last) { const t = Buffer.concat(parts).toString(); parts = []; line(t) } }
      }
    })
    sock.on('close', () => up.close()); sock.on('error', () => up.close())
  })
  return new Promise(go => s.listen(port, '127.0.0.1', () => go(s)))
}

// ── The checks ──
await model(PORT + 1)
const h = home('signin', PORT + 1), srv = start(h, ['serve', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN })
const line = await until(() => /READY port=(\d+)/.exec(srv.out + srv.err))
if (!line) { console.error('no server', srv.out, srv.err); process.exit(1) }
await bridge(PORT, `ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`)
const out = process.env.OUT || fs.mkdtempSync(path.join(h.dir, 'out-'))
// Nothing may open a browser on the machine of a test.
const bin = path.join(h.dir, 'bin'); fs.mkdirSync(bin); for (const x of ['xdg-open', 'open']) fs.writeFileSync(path.join(bin, x), `#!/bin/sh\necho "$1" >> ${h.dir}/opened\n`, { mode: 0o755 })
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|KEY|SECRET|PROXY|^GIT_/i.test(k)))
async function app(name, steps, route = 'settings/providers', more = []) {
  if (process.env.ONLY && process.env.ONLY !== name) return false
  reset(); fs.rmSync(path.join(h.dir, 'opened'), { force: true })
  const config = path.join(h.dir, `desk-${name}.json`); fs.writeFileSync(config, JSON.stringify({ cwd: h.work }))
  const p = spawn(APP, ['--shot', route, path.join(out, name + '.png'), '--address', `http://127.0.0.1:${PORT}`, '--token', TOKEN, '--size', '1200x900', ...more, ...steps.flatMap(s => ['--do', s.replace('OUT', out)])], { env: { ...ENV, PATH: bin + path.delimiter + process.env.PATH, HOME: h.dir, BHERMES_HOME: h.dir, BHERMES_DESKTOP_CONFIG: config } })
  let err = ''; p.stderr.on('data', d => err += d); const code = await new Promise(r => p.on('exit', r))
  ok(name, code === 0, err); return true
}
const did = (method, p) => asked.some(a => a.method === method && a.path === p)
const opened = () => fs.existsSync(path.join(h.dir, 'opened')) ? fs.readFileSync(path.join(h.dir, 'opened'), 'utf8') : ''

if (await app('device', ['until Nous Portal', 'shot OUT/list.png', 'click Sign in #1', 'until WXYZ-1234', 'shot OUT/code.png', 'until Nous Portal is connected as ann@example.com', 'shot OUT/done.png', 'click Done', 'gone is connected as', 'until Connected', 'until Sign out'])) {
  ok('device: started and asked', did('POST', 'nous/start') && asked.filter(a => a.path === 'nous/poll/s1').length === 4, asked)
  if (WIN) console.log('not checked on Windows: that the page opens in the browser'); else ok('device: page opened once', opened() === 'http://127.0.0.1:9/device\n', opened())
  ok('device: not cancelled at the end', !did('DELETE', 'sessions/s1'))
}
if (await app('browser', ['until Claude subscription', 'click Sign in #2', 'until Authorize Bloody Hermes there', 'type bad', 'key enter', 'until That code is not right.', 'shot OUT/browser.png', 'key mod+a', 'type good#code', 'click Continue', 'until Claude subscription is connected.']))
  ok('browser: both codes sent', asked.filter(a => a.path === 'anthropic/submit').map(a => a.body.code).join() === 'bad,good#code' && asked.every(a => a.path !== 'anthropic/submit' || a.body.session_id === 's2'), asked)
if (await app('external', ['until Qwen Code', 'click Sign in #4', 'until qwen login', 'until It needs its own program.', 'shot OUT/command.png', "click I've signed in", 'gone qwen login']))
  ok('external: no start, list read again', !did('POST', 'qwen-oauth/start') && asked.filter(a => a.method === 'GET' && a.path === '').length >= 2, asked)
await app('failed', ['until The sign-in was withdrawn. Sign in again.', 'click Sign in #6', 'until The provider did not answer.', 'shot OUT/failed.png', 'click Use an API key', 'until OpenRouter'])
if (await app('denied', ['until Refusing Inc', 'click Sign in #7', 'until You said no on the page.', 'click Try again', 'until You said no on the page.'])) ok('denied: two starts', asked.filter(a => a.path === 'slow/start').length === 2)
never = true // somebody who cancels has not signed in, however slow this machine is
if (await app('cancel', ['until Nous Portal', 'click Sign in #1', 'until WXYZ-1234', 'click Cancel', 'gone WXYZ-1234', 'wait 1500'])) ok('cancel: session ended', did('DELETE', 'sessions/s1'), asked)
never = false
if (await app('people', ['until Nous Portal', 'click Sign in #1', 'until is connected as', 'click Done', 'until Connected', 'click More for Nous Portal', 'click Show the accounts', 'until bob@example.com', 'until Plan limit reached', 'shot OUT/people.png', 'click Remove bob@example.com', 'until is forgotten on the server', 'key enter', 'gone bob@example.com', 'click Sign out #1', 'until Sign out of Nous Portal?', 'key enter', 'until did not confirm it'])) {
  ok('people: one removed', did('DELETE', 'nous/accounts/e2')); ok('people: signed out', did('DELETE', 'nous'))
}
srv.kill(); await srv.gone
if (!process.env.OUT) fs.rmSync(h.dir, { recursive: true, force: true })
done()
