// Local models: an engine and a Hugging Face of our own stand in for the real ones, so that the
// whole way is covered: install, search, download with a break, checksum, start, chat, give back.
import { model, home, start, until, socket, ok, done, sleep, PORT, WIN } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'
if (WIN) { console.log('skipped: the engine here is a script'); process.exit(0) }
const MP = PORT + 3, HF = PORT + 4, EP = PORT + 5, TOKEN = 'test-token-0123456789'
const m = await model(MP)
const h = home('local', MP, `local_runtime:\n  port: ${EP}\n`)
const sha = b => crypto.createHash('sha256').update(b).digest('hex')

// A model file as small as one can be: a header and one tensor
function gguf(arch, nums, tensor, size, name) {
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }, u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }
  const str = s => Buffer.concat([u64(s.length), Buffer.from(s)])
  const kv = [['general.architecture', arch], ['general.name', name], ...Object.entries(nums)]
  const head = Buffer.concat([Buffer.from('GGUF'), u32(3), u64(1), u64(kv.length), ...kv.map(([k, v]) => typeof v === 'string' ? Buffer.concat([str(k), u32(8), str(v)]) : Buffer.concat([str(k), u32(10), u64(v)])), str(tensor), u32(1), u64(size / 4), u32(0), u64(0)])
  return Buffer.concat([head, Buffer.alloc((32 - head.length % 32) % 32), crypto.randomBytes(size)])
}
const llama = { 'llama.block_count': 1, 'llama.context_length': 131072, 'llama.embedding_length': 64, 'llama.attention.head_count': 2, 'llama.attention.head_count_kv': 2 }
const tiny = gguf('llama', llama, 'blk.0.ffn_up.weight', 3_000_000, 'Tiny'), bad = gguf('llama', llama, 'blk.0.ffn_up.weight', 4096, 'Bad'), eye = gguf('clip', { 'clip.vision.projection_dim': 64 }, 'v.w', 4096, 'eye')
const own = path.join(h.dir, 'mine'); fs.mkdirSync(own); fs.writeFileSync(path.join(own, 'Own-Q8_0.gguf'), gguf('llama', llama, 'blk.0.ffn_up.weight', 4096, 'Own')); fs.writeFileSync(path.join(own, 'notes.gguf'), 'no model')

// The engine: a program that answers as llama-server does in its router mode
const box = fs.mkdtempSync(path.join(h.dir, 'box-')); fs.mkdirSync(box + '/llama-b1/', { recursive: true })
fs.writeFileSync(box + '/llama-b1/llama-server', `#!${process.execPath}
const http = require('http'), fs = require('fs'), a = process.argv.slice(2), of = k => a[a.indexOf(k) + 1]
if (a.includes('--version')) { console.log('version: 12969'); process.exit(0) }
if (a.includes('--help')) { console.log('--load-mode'); process.exit(0) }
if (a.includes('--list-devices')) { console.log('Available devices:'); process.exit(0) }
if (fs.existsSync('${h.dir}/break')) { console.error('error: no memory for that'); process.exit(3) }
const key = fs.readFileSync(of('--api-key-file'), 'utf8').trim(), ini = fs.readFileSync(of('--models-preset'), 'utf8')
fs.appendFileSync('${h.dir}/engine.log', JSON.stringify({ args: a, secret: Object.keys(process.env).filter(k => /KEY|TOKEN|SECRET/.test(k)), ini }) + '\\n')
const state = {}, ears = []; for (const x of ini.matchAll(/^\\[(.+)\\]$/gm)) state[x[1]] = 'unloaded'
const tell = (model, data) => ears.forEach(r => r.write('data: ' + JSON.stringify({ model, event: 'model_status', data }) + '\\n\\n'))
async function load(id) { if (state[id] === 'loaded') return; state[id] = 'loading'; for (const v of [0.2, 0.6, 1]) { tell(id, { status: 'loading', progress: { stages: ['text_model'], current: 'text_model', value: v } }); await new Promise(r => setTimeout(r, 500)) } state[id] = 'loaded'; tell(id, { status: 'loaded' }) }
http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
  const u = new URL(q.url, 'http://x'), json = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
  if (u.pathname === '/health') return json({ status: 'ok' })
  if (q.headers.authorization !== 'Bearer ' + key) return json({ error: { message: 'bad key' } }, 401)
  const j = b.length ? JSON.parse(Buffer.concat(b)) : {}
  if (u.pathname === '/models' || u.pathname === '/v1/models') return json({ data: Object.entries(state).map(([id, value]) => ({ id, status: { value } })) })
  if (u.pathname === '/models/sse') { r.writeHead(200, { 'content-type': 'text/event-stream' }); ears.push(r); return }
  if (u.pathname === '/models/unload') { state[j.model] = 'unloaded'; return json({ success: true }) }
  if (u.pathname === '/props') return json({ default_generation_settings: { n_ctx: 131072 } })
  if (u.pathname === '/slots') return json([{ is_processing: false }])
  if (u.pathname === '/metrics') return r.end('llamacpp:prompt_tokens_total 1\\n')
  if (u.pathname === '/v1/chat/completions') { if (!(j.model in state)) return json({ error: { message: 'no such model' } }, 404); await load(j.model)
    fs.appendFileSync('${h.dir}/chat.log', JSON.stringify(j).slice(0, 300) + '\\n')
    r.writeHead(200, { 'content-type': 'text/event-stream' }); for (const d of [{ content: 'hello from ' }, { content: j.model }]) r.write('data: ' + JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: null }] }) + '\\n\\n')
    r.write('data: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 } }) + '\\n\\n'); return r.end('data: [DONE]\\n\\n') }
  json({ error: 'no ' + u.pathname }, 404)
}) }).listen(+of('--port'), '127.0.0.1')
`, { mode: 0o755 })
execFileSync('tar', ['-czf', h.dir + '/engine.tar.gz', '-C', box, 'llama-b1'])
const engine = fs.readFileSync(h.dir + '/engine.tar.gz'), sys = process.platform + '-' + process.arch
fs.writeFileSync(h.dir + '/engines', ['cpu', 'metal'].map(b => `${b}|${sys}|${sha(engine)}|http://127.0.0.1:${HF}/engine.tar.gz`).join('\n'))

// Hugging Face: a list, a tree, and files that can be asked for in parts
const files = { 'Tiny-Q4_0.gguf': tiny, 'Tiny-Q8_0.gguf': bad, 'mmproj-F16.gguf': eye }, asked = []
let slow = true
const hub = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'); asked.push({ url: q.url, range: q.headers.range, agent: q.headers['user-agent'] })
  const json = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
  if (u.pathname === '/engine.tar.gz') return r.end(engine)
  if (u.pathname === '/api/models') return json([{ id: 'acme/Tiny-GGUF', downloads: 12, likes: 3, lastModified: '2026-12-01', gated: false }, { id: '../../etc/passwd', downloads: 1 }])
  if (u.pathname === '/api/models/acme/Tiny-GGUF/tree/main') return json(Object.entries(files).map(([p, b]) => ({ type: 'file', path: p, size: b.length, lfs: { oid: p.includes('Q8_0') ? sha('other') : sha(b), size: b.length } })).concat({ type: 'file', path: '../evil.gguf', size: 5, lfs: { oid: sha('x'), size: 5 } }, { type: 'file', path: 'Tiny-Q2_K.gguf', size: 5 }))
  const f = files[u.pathname.replace('/acme/Tiny-GGUF/resolve/main/', '')]
  if (!f) { r.statusCode = 404; return r.end() }
  const from = +(/bytes=(\d+)-/.exec(q.headers.range || '')?.[1] || 0), part = f.subarray(from)
  r.writeHead(from ? 206 : 200, { 'content-length': part.length, 'accept-ranges': 'bytes', ...(from && { 'content-range': `bytes ${from}-${f.length - 1}/${f.length}` }) })
  for (let i = 0; i < part.length; i += 100_000) { if (r.destroyed) return; r.write(part.subarray(i, i + 100_000)); if (slow && part.length > 200_000) await sleep(150) }
  r.end()
}).listen(HF, '127.0.0.1')

const env = { HF_ENDPOINT: `http://127.0.0.1:${HF}`, BHERMES_ENGINE_LIST: h.dir + '/engines', BHERMES_TEST_FAST: '1', HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, OPENROUTER_API_KEY: 'sk-or-must-not-leak-1' }
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], env)
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const base = `http://127.0.0.1:${line[1]}/api/local-models/`
const rest = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); let j = {}; try { j = JSON.parse(await r.text()) } catch {} return { http: r.status, ...j } }
const get = p => rest('GET', p), post = (p, b = {}) => rest('POST', p, b)
const job = async (id, want = ['done', 'error', 'paused'], ms = 30000) => await until(async () => { const j = await get('jobs/' + id); return want.includes(j.status) ? j : null }, ms) || await get('jobs/' + id)

let st = await get('status')
ok('nothing there yet', st.http === 200 && !st.runtime_installed && !st.enabled && !st.server_running, st)
ok('no key, no answer', (await fetch(base + 'status')).status === 401)
const hw = await get('hardware'); ok('hardware', hw.ram_bytes > 1e8 || hw.ram_total_bytes > 1e8 || Object.values(hw).some(x => x > 1e8), hw)
const cat = await get('catalog'); ok('catalogue', (cat.models || cat.entries || []).length === 7, Object.keys(cat))
ok('the engine is refused while it is not there', (await post('server', { action: 'start' })).http >= 400)

// Install
let j = await post('runtime/install', {}); ok('install: a job', !!j.job_id, j)
j = await job(j.job_id); ok('install: done', j.status === 'done', j)
st = await get('status'); ok('install: status', st.runtime_installed && ['cpu', 'metal'].includes(st.runtime_backend), st)

// Search and download
const found = await get('search?q=tiny'); ok('search: names that could climb out are left away', found.hits?.length === 1 && found.hits[0].repo === 'acme/Tiny-GGUF', found)
const list = await get('search/files?repo=acme/Tiny-GGUF'); ok('search: builds', list.files?.some(f => f.label === 'Q4_0') && !JSON.stringify(list).includes('evil') && !JSON.stringify(list).includes('mmproj'), list)
ok('a path out of the folder is refused', (await post('download-browsed', { repo: 'acme/Tiny-GGUF', paths: ['../evil.gguf'] })).http >= 400)
j = await post('download-browsed', { repo: 'acme/Tiny-GGUF', paths: ['Tiny-Q4_0.gguf'] }); const id = j.job_id
const half = await until(async () => { const x = await get('jobs/' + id); return x.done_bytes > 300_000 ? x : null })
ok('download: progress', half && half.total_bytes >= tiny.length && half.percent > 0 && half.percent < 100, half)
await post('download/pause', { job_id: id }); ok('download: paused', (await job(id, ['paused'])).status === 'paused')
slow = false; await post('download/resume', { job_id: id }); j = await job(id)
ok('download: done', j.status === 'done', j); ok('download: went on where it stopped', asked.some(a => a.url.includes('Tiny-Q4') && /bytes=[1-9]/.test(a.range || '')))
const all = () => execFileSync('find', [h.dir + '/models', h.dir + '/runtimes', '-type', 'f'], { encoding: 'utf8' })
ok('download: the picture part came too', all().includes('mmproj'), all())
j = await post('download-browsed', { repo: 'acme/Tiny-GGUF', paths: ['Tiny-Q8_0.gguf'] }); j = await job(j.job_id)
ok('a wrong checksum is no model', j.status === 'error' && /checksum|match/i.test(j.error || '') && !fs.existsSync(h.dir + '/models/Tiny-Q8_0.gguf'), j)
j = await post('download-browsed', { repo: 'acme/Tiny-GGUF', paths: ['Tiny-Q2_K.gguf'] }); j = j.job_id ? await job(j.job_id) : j
ok('no checksum, no download', j.status === 'error' || j.http >= 400, j)

// Files of one's own
ok('own file', (await post('sideload', { path: own + '/Own-Q8_0.gguf' })).http === 200)
ok('own file: not a model', (await post('sideload', { path: own + '/notes.gguf' })).http >= 400)
ok('own file: not there', (await post('sideload', { path: '/etc/nope.gguf' })).http >= 400)

// Activate starts the engine and makes the model the default
j = await post('activate', { model_id: 'Tiny-Q4_0' }); if (j.job_id) j = await job(j.job_id)
ok('activate', j.http === 200 || j.status === 'done', j)
st = await get('status'); ok('the engine runs', st.server_running && st.active_model_id === 'Tiny-Q4_0', st)
const ran = JSON.parse(fs.readFileSync(h.dir + '/engine.log', 'utf8').trim().split('\n')[0])
ok('the engine hears only this machine', ran.args.join(' ').includes('--host 127.0.0.1') && !ran.args.join(' ').includes('must-not-leak'))
ok('the engine gets none of the keys', ran.secret.length === 0, ran.secret)
ok('the engine sees pictures and a whole window', ran.ini.includes('[Tiny-Q4_0]') && ran.ini.includes('mmproj = ') && ran.ini.includes('ctx-size = 131072'), ran.ini)
ok('the config names it', fs.readFileSync(h.dir + '/config.yaml', 'utf8').includes('provider: llamacpp'))

// A chat
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' })
await c.call('prompt.submit', { session_id: a.session_id, text: 'hi' })
const load = await until(async () => { const x = await get('status'); return x.loading?.['Tiny-Q4_0']?.percent > 0 ? x : null }, 8000)
ok('loading shows how far it is', load?.loading['Tiny-Q4_0'].percent <= 100, load?.loading)
const t = await until(() => c.events.find(e => e.type === 'message.complete'), 30000)
ok('chat: answered by the local model', t?.payload.text?.includes('hello from Tiny-Q4_0') || JSON.stringify(t).includes('hello from Tiny-Q4_0'), t)
const mo = await c.call('model.options'); ok('the list of models has it', mo.providers?.some(p => p.slug === 'llamacpp' && p.models.includes('Tiny-Q4_0') && p.models.includes('Own-Q8_0')), mo.providers?.map(p => p.slug))
st = await get('status'); ok('it is in memory now', st.loaded_models?.['Tiny-Q4_0'] === 'loaded', st.loaded_models)
ok('give it back', (await post('eject', { model_id: 'Tiny-Q4_0' })).http === 200 && (await get('status')).loaded_models?.['Tiny-Q4_0'] === undefined)

// The command line, turning off, and an engine that breaks
const cli = async (...x) => { const p = start(h, ['local', ...x], env); await p.gone; return p }
let p = await cli('status'); ok('cli status', p.code === 0 && p.out.includes('Tiny-Q4_0'), p.out + p.err)
p = await cli('list'); ok('cli list', p.out.includes('qwen3.8-27b'), p.out + p.err)
p = await cli('nonsense'); ok('cli: usage', p.code !== 0 && (p.err + p.out).includes('bhermes local'))
ok('stop', (await post('server', { action: 'stop' })).http === 200 && !(await get('status')).server_running)
ok('stopped for good', !(await fetch(`http://127.0.0.1:${EP}/health`).then(() => true, () => false)))
await c.call('prompt.submit', { session_id: a.session_id, text: 'again' }); const t2 = await until(() => c.events.filter(e => e.type === 'message.complete' || e.type === 'error')[1], 15000)
ok('chat while it is off says so', /turned off/i.test(JSON.stringify(t2)), t2)
fs.writeFileSync(h.dir + '/break', ''); const br = await post('server', { action: 'start' })
ok('an engine that breaks says why', br.http >= 400 && /no memory/.test(JSON.stringify(br)), br)
fs.rmSync(h.dir + '/break'); await post('server', { action: 'stop' })
ok('start again', (await post('server', { action: 'start' })).http === 200, await get('status'))
ok('remove', (await rest('DELETE', 'models/Tiny-Q4_0')).http === 200 && !fs.existsSync(h.dir + '/models/Tiny-Q4_0.gguf'))
ok('remove: an own file stays', (await rest('DELETE', 'models/Own-Q8_0')).http === 200 && fs.existsSync(own + '/Own-Q8_0.gguf'))
await post('server', { action: 'stop' }); await sleep(300)
s.kill(); await s.gone; hub.close()
if (!process.env.KEEP) fs.rmSync(h.dir, { recursive: true, force: true })
done()
