// Shared parts of the server checks: a scripted model, a fresh home folder and the program itself.
// A prompt holding {{JSON}} decides what the model does: {steps:[[[tool,args],...],...], final, think, wait}.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
export const WIN = process.platform === 'win32', EXE = WIN ? '.exe' : ''
export const BIN = process.env.BHERMES || fileURLToPath(new URL('../../bhermes' + EXE, import.meta.url))
export const PORT = +(process.env.PORT || 18900)
export const sleep = ms => new Promise(r => setTimeout(r, ms))
let passed = 0, failed = 0
export function ok(name, yes, more) { if (yes) passed++; else { failed++; console.log('FAIL', name, more === undefined ? '' : JSON.stringify(more).slice(0, 600)) } }
export function done() { console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0) }

const text = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x.text || '').join('') : ''
export const seen = []
export function model(port) {
  let n = 0
  const s = http.createServer((q, r) => {
    if (q.method === 'GET') { r.setHeader('content-type', 'application/json'); return r.end('{"data":[{"id":"mock-a"},{"id":"mock-b"}]}') }
    const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
      const j = JSON.parse(Buffer.concat(b)); seen.push({ auth: q.headers.authorization, body: j, headers: q.headers, url: q.url })
      let at = -1, plan = { final: 'plain answer' }
      for (let i = j.messages.length - 1; i >= 0; i--) { const m = j.messages[i].role === 'user' && /^.*\{\{(.*)\}\}/s.exec(text(j.messages[i].content)); if (m) { at = i; plan = JSON.parse(`{${m[1]}}`); break } }
      const step = at < 0 ? 0 : j.messages.slice(at + 1).filter(m => m.role === 'assistant').length
      const calls = plan.steps?.[step]; const id = 'c' + ++n
      if (plan.status) { r.statusCode = plan.status; return r.end('{"error":{"message":"scripted failure"}}') }
      const tc = calls?.map((c, i) => ({ index: i, id: `call_${id}_${i}`, type: 'function', function: { name: c[0], arguments: JSON.stringify(c[1]) } }))
      const u = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 }
      if (!j.stream) { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ id, model: j.model, choices: [{ index: 0, message: { role: 'assistant', content: tc ? null : plan.final ?? 'ok', tool_calls: tc }, finish_reason: tc ? 'tool_calls' : 'stop' }], usage: u })) }
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      const ev = (d, f = null) => r.write('data: ' + JSON.stringify({ id, choices: [{ index: 0, delta: d, finish_reason: f }] }) + '\n\n')
      if (plan.think && step === 0) ev({ reasoning_content: plan.think })
      if (tc) { ev({ tool_calls: tc }); ev({}, 'tool_calls') } else {
        for (const w of (plan.final ?? 'ok').split(/(?<= )/)) { if (plan.wait) await sleep(plan.wait); if (r.destroyed) return; ev({ content: w }) }
        ev({}, 'stop')
      }
      r.write('data: ' + JSON.stringify({ id, choices: [], usage: u }) + '\n\n'); r.end(plan.nodone ? undefined : 'data: [DONE]\n\n')
    })
  })
  return new Promise(go => s.listen(port, '127.0.0.1', () => go(s)))
}

export function home(name, modelPort, extra = '') {
  // Spelled as the program spells it: links followed, long names, forward slashes.
  const dir = plain(fs.realpathSync.native(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `bh-${name}-`))))
  const work = dir + '/work'; fs.mkdirSync(work)
  fs.writeFileSync(path.join(dir, 'config.yaml'), `model:\n  default: mock-a\n  base_url: http://127.0.0.1:${modelPort}/v1\n  api_key: upstream-secret\n  supports_vision: true\napprovals:\n  mode: manual\n${extra}`)
  return { dir, work }
}

export const plain = p => WIN ? p.replaceAll('\\', '/') : p
// What a program on Windows cannot do without, and nothing of the person's own.
export function base(dir) {
  const e = { PATH: process.env.PATH, HOME: dir }
  if (WIN) { delete e.HOME; e.USERPROFILE = dir.replaceAll('/', '\\'); for (const k of ['SystemRoot', 'SystemDrive', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'NUMBER_OF_PROCESSORS', 'LOCALAPPDATA', 'APPDATA', 'HERMES_GIT_BASH_PATH']) if (process.env[k]) e[k] = process.env[k] }
  return e
}
export function start(h, args, env = {}) {
  const p = spawn(BIN, args, { cwd: h.work, env: { ...base(h.dir), BHERMES_HOME: h.dir, ...env } })
  p.out = ''; p.err = ''
  p.stdout.on('data', d => p.out += d); p.stderr.on('data', d => p.err += d)
  // A check that ends early leaves no server behind.
  process.on('exit', () => p.kill())
  p.gone = new Promise(r => p.on('exit', (c, s) => { p.code = c ?? s; r(p.code) }))
  return p
}
export async function until(f, ms = WIN ? 30000 : 10000) { const end = Date.now() + ms; for (;;) { const x = await f(); if (x) return x; if (Date.now() > end) return null; await sleep(15) } }

// One JSON-RPC client, over a WebSocket or over a pair of streams.
export class Rpc {
  constructor(send) { this.send = send; this.n = 0; this.wait = new Map(); this.events = []; this.asks = []; this.onask = null }
  take(line) {
    const m = JSON.parse(line)
    if (m.method === 'event') { this.events.push(m.params); return }
    if (m.method) { this.asks.push(m); if (this.onask) this.onask(m); return }
    const w = this.wait.get(m.id); if (w) { this.wait.delete(m.id); w(m) }
  }
  raw(method, params) { const id = ++this.n; const p = new Promise(r => this.wait.set(id, r)); this.send(JSON.stringify({ jsonrpc: '2.0', id, method, params })); return p }
  async call(method, params) { const m = await this.raw(method, params); if (m.error) throw Object.assign(new Error(m.error.message), { code: m.error.code }); return m.result }
  event(type, sid, from = 0) { return until(() => this.events.slice(from).find(e => e.type === type && (!sid || e.session_id === sid))) }
  turn(sid, from = 0) { return this.event('message.complete', sid, from) }
}
export async function socket(url) {
  const ws = new WebSocket(url); const c = new Rpc(s => ws.send(s)); c.ws = ws
  ws.onmessage = e => c.take(e.data)
  c.closed = new Promise(r => ws.onclose = e => { c.code = e.code; r(e.code) })
  await new Promise(r => { ws.onopen = r; ws.onerror = r })
  return c
}
