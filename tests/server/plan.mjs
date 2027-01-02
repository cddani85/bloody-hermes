// A stand-in for Codex's program and for the servers behind a ChatGPT plan. On Windows the program
// lies there as npm leaves it, as a batch file.
import { WIN } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = () => Math.floor(Date.now() / 1000)
export const jwt = (who, life) => `${b64({ alg: 'none' })}.${b64({ exp: now() + life, iat: now(), email: who + '@example.org', jti: Math.random(), 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-' + who } })}.x`
// What the servers heard, and what the checks set: `visited` is the page that was opened.
export const plan = { visited: 0, asked: [], refused: '' }
export const servers = P => http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => {
  const p = q.url, say = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }, key = (q.headers.authorization || '').slice(7)
  if (p.startsWith('/authorize')) { plan.visited++; return say(200, {}) }
  if (p.startsWith('/visited')) return say(plan.visited ? 200 : 404, {})
  if (p.startsWith('/models')) return say(200, { models: /client_version=99/.test(p) ? [{ slug: 'gpt-6.2-sol', context_window: 272000, visibility: 'list' }, { slug: 'gpt-6-sol', context_window: 272000, visibility: 'list' }] : [{ slug: 'gpt-old' }] })
  if (p.startsWith('/responses')) {
    const j = JSON.parse(Buffer.concat(b)); plan.asked.push({ key, model: j.model, h: q.headers }); if (key === plan.refused) return say(401, { error: { message: 'token_invalidated' } })
    r.writeHead(200); /* the real server names no content type */ const id = 'r1', item = { type: 'message', id: 'm1', role: 'assistant', content: [{ type: 'output_text', text: 'hello from the plan' }] }
    for (const e of [{ type: 'response.created', response: { id } }, { type: 'response.output_text.delta', delta: 'hello from the plan', item_id: 'm1', output_index: 0, content_index: 0 }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id, status: 'completed', output: [item], usage: { input_tokens: 5, output_tokens: 5, total_tokens: 10 } } }]) r.write(`data: ${JSON.stringify(e)}\n\n`)
    return r.end() }
  say(404, {})
}) }).listen(P, '127.0.0.1')

const fake = S => `#!/usr/bin/env node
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
export function codex(h, port) {   // puts the program there and answers the PATH that has it
  const bin = h.dir + '/npm', js = bin + '/node_modules/@openai/codex/bin/codex.js'; fs.mkdirSync(path.dirname(js), { recursive: true }); fs.writeFileSync(js, fake(`http://127.0.0.1:${port}`), { mode: 0o755 })
  if (WIN) fs.writeFileSync(bin + '/codex.cmd', '@ECHO off\r\nexit 9\r\n'); else fs.symlinkSync(js, bin + '/codex')
  return { PATH: bin + path.delimiter + process.env.PATH }
}
