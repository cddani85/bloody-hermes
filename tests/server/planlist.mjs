// An invented ChatGPT plan: sign-in by device code, the list of models and the answers. Nothing real is asked.
// `script` maps a prompt to {steps:[[[tool,args],...],...], final, think, wait}, like the {{JSON}} of lib.mjs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
import { start, sleep } from './lib.mjs'
const CID = 'test-app-id', b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = () => Math.floor(Date.now() / 1000)
const levels = s => s.split(' ').map(effort => ({ effort })), tiers = s => s.split(' ').map(id => ({ id }))
export const MODELS = [
  { slug: 'gpt-6.2-sol', visibility: 'list', priority: 1, context_window: 500000, minimal_client_version: '1.0.0', supported_reasoning_levels: levels('low medium high xhigh max'), service_tiers: tiers('priority ultrafast') },
  { slug: 'gpt-6-sol', visibility: 'list', priority: 2, context_window: 272000, supported_reasoning_levels: levels('none low medium high xhigh max'), service_tiers: tiers('priority') },
  { slug: 'gpt-5.3-codex', visibility: 'list', priority: 3, context_window: 272000, supported_reasoning_levels: levels('low medium high xhigh'), service_tiers: [] },
  { slug: 'hidden-one', visibility: 'hide' }]
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const plain = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => x.text || '').join('') : ''

export function plan(port, script = {}) {
  const S = `http://127.0.0.1:${port}`, asked = [], heads = [], lists = [], drawn = []
  let n = 0, polls = 0
  const s = http.createServer((q, r) => {
    const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
      const u = new URL(q.url, S), p = u.pathname; let j = {}; try { j = JSON.parse(Buffer.concat(b)) } catch {}
      const say = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
      if (p === '/oai/api/accounts/deviceauth/usercode') return say(200, { user_code: 'WXYZ-9', device_auth_id: 'd1', interval: '1' })
      if (p === '/oai/api/accounts/deviceauth/token') return polls++ ? say(200, { authorization_code: 'ac-1', code_verifier: 'v'.repeat(50) }) : say(403, {})
      if (p === '/oai/oauth/token') return say(200, { access_token: `${b64({ alg: 'none' })}.${b64({ iat: now(), exp: now() + 36000, sub: 'ann', client_id: CID, email: 'ann@example.org', 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-ann' } })}.sig`, refresh_token: 'rt-1', expires_in: 36000, token_type: 'Bearer' })
      if (p === '/backend/wham/usage') return say(200, { plan_type: 'plus', rate_limit: { primary_window: { used_percent: 12, limit_window_seconds: 18000, reset_at: now() + 7200 } } })
      if (p.startsWith('/backend/codex/images/')) { drawn.push({ path: p, h: q.headers, body: j }); return say(200, { size: '1024x1024', quality: 'medium', data: [{ b64_json: PNG }] }) }
      // A Mac opens the sign-in page in its browser, which asks for more than the page.
      if (q.method === 'GET' && !p.endsWith('/models')) { r.writeHead(404); return r.end() }
      if (q.method === 'GET') {
        const v = u.searchParams.get('client_version') || ''; lists.push(v)
        return say(200, { models: MODELS.filter(m => !m.minimal_client_version || +v.split('.')[0] >= +m.minimal_client_version.split('.')[0]) })
      }
      asked.push(j); heads.push(q.headers)
      const items = j.input || []; let at = -1
      for (let i = items.length - 1; i >= 0; i--) if (items[i].role === 'user') { at = i; break }
      const words = plain(items[at]?.content), key = Object.keys(script).find(k => words.includes(k)), todo = key ? script[key] : { final: 'plain answer' }
      // The calls of one step come back as one item each.
      let done = items.slice(at + 1).filter(m => m.type === 'function_call').length, step = 0
      while (todo.steps?.[step] && done >= todo.steps[step].length) done -= todo.steps[step++].length
      const calls = todo.steps?.[step]
      r.writeHead(200) // the real server names no content type
      const ev = o => r.write(`data: ${JSON.stringify(o)}\n\n`)
      if (step === 0 && todo.think) { ev({ type: 'response.reasoning_summary_text.delta', delta: todo.think }); await sleep(todo.pause || 0) }
      if (calls) for (const c of calls) ev({ type: 'response.output_item.done', item: { type: 'function_call', call_id: `c${++n}`, name: c[0], arguments: JSON.stringify(c[1]) } })
      else {
        for (const w of (todo.final ?? 'ok').split(/(?<= )/)) { if (todo.wait) await sleep(todo.wait); ev({ type: 'response.output_text.delta', delta: w }) }
        ev({ type: 'response.output_item.done', item: { type: 'message', content: [{ type: 'output_text', text: todo.final ?? 'ok' }] } })
      }
      ev({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 14200, output_tokens: 180 } } }); r.end()
    })
  })
  const env = { BHERMES_OPENAI_CODEX_AUTH_URL: `${S}/oai`, BHERMES_CODEX_BASE_URL: `${S}/backend/codex` }
  return new Promise(go => s.listen(port, '127.0.0.1', () => go({ asked, heads, lists, drawn, env, close: () => s.close() })))
}

/// A home folder that is signed in to the plan.
export async function plan_home(name, to, extra = '') {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), `bh-${name}-`)), work = path.join(dir, 'work'); fs.mkdirSync(work)
  fs.writeFileSync(path.join(dir, 'config.yaml'), `model:\n  default: gpt-6.2-sol\n  provider: openai-codex\nauth:\n  client_ids: {openai-codex: ${CID}}\napprovals:\n  mode: manual\ndisplay: {auto_title: false}\n${extra}`)
  const h = { dir, work }, p = start(h, ['auth', 'login', 'openai-codex'], to.env); p.stdin.end(); await p.gone
  if (p.code !== 0) throw new Error(p.out + p.err)
  return h
}
