// The WebSocket protocol of `bhermes serve`, end to end.
import { model, home, start, until, socket, ok, done, sleep, PORT, seen, WIN } from './lib.mjs'
import fs from 'node:fs'; import http from 'node:http'
// The last question of a chat. A look back at it may follow at once by itself.
const question = () => seen.filter(x => !JSON.stringify(x.body.messages?.at(-1)).includes('Review the conversation above')).at(-1)
const MP = PORT + 1, TOKEN = 'test-token-0123456789'
const m = await model(MP), h = home('ws', MP, 'memory: {nudge_interval: 0}\nskills: {creation_nudge_interval: 0}\n')
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out))
if (!line) { console.log(s.out, s.err); process.exit(1) }
const port = +line[1], base = `http://127.0.0.1:${port}`, url = `ws://127.0.0.1:${port}/api/ws?token=${TOKEN}`
const get = (p, o = {}) => fetch(base + p, { ...o, headers: { 'x-hermes-session-token': TOKEN, ...o.headers } })
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`

// Who may come in
ok('status is public', (await (await fetch(base + '/api/status')).json()).version)
ok('no token', (await fetch(base + '/api/sessions')).status === 401)
ok('wrong token', (await fetch(base + '/api/sessions', { headers: { authorization: 'Bearer nope' } })).status === 401)
ok('bearer token', (await fetch(base + '/api/sessions', { headers: { authorization: 'Bearer ' + TOKEN } })).status === 200)
const rawGet = (headers, path = '/api/sessions') => new Promise(r => http.get({ port, host: '127.0.0.1', path, headers }, x => { x.resume(); r(x) }))
ok('foreign Host', (await rawGet({ host: 'evil.com', 'x-hermes-session-token': TOKEN })).statusCode === 400)
ok('foreign Origin', (await rawGet({ origin: 'https://evil.com', 'x-hermes-session-token': TOKEN })).statusCode === 403)
ok('bad socket token', (await (await socket(url + 'x')).closed) === 4401)
const t = await (await get('/api/auth/ws-ticket', { method: 'POST' })).json()
const byTicket = await socket(`ws://127.0.0.1:${port}/api/ws?ticket=${t.ticket}`)
ok('ticket works', await byTicket.event('gateway.ready')); byTicket.ws.close()
ok('ticket works once', (await (await socket(`ws://127.0.0.1:${port}/api/ws?ticket=${t.ticket}`)).closed) === 4401)

const c = await socket(url)
const ready = await c.event('gateway.ready')
ok('ready', ready?.payload.replay_epoch && ready.payload.heartbeat && !('session_authority' in ready.payload), ready)
await c.call('client.capabilities', { server_requests: true })
ok('unknown method', (await c.raw('no.such', {})).error.code === -32601)
ok('missing part says so', /not available/.test((await c.raw("billing.state", {})).error?.message))
ok('bad JSON', await (async () => { const p = new Promise(r => c.wait.set(null, r)); c.send('{nope'); return (await p).error.code === -32700 })())

// A turn with text, reasoning and a tool
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' })
ok('create', a.session_id && a.stored_session_id && a.info.cwd === h.work && a.info.model === 'mock-a', a)
const r1 = await c.call('prompt.submit', { session_id: a.session_id, text: 'first ' + plan({ steps: [[['write_file', { path: 'a.txt', content: 'hi\n' }]], [['terminal', { command: 'cat a.txt' }]]], final: 'All done now.', think: 'hmm' }) })
ok('submit', r1.status === 'streaming', r1)
const e1 = await c.turn(a.session_id)
ok('complete', e1?.payload.text === 'All done now.' && e1.payload.status === 'complete', e1)
const mine = c.events.filter(e => e.session_id === a.session_id)
ok('deltas', mine.filter(e => e.type === 'message.delta').map(e => e.payload.text).join('').trim() === 'All done now.', mine.filter(e => e.type === 'message.delta'))
ok('reasoning', mine.some(e => e.type === 'reasoning.delta' && e.payload.text === 'hmm'))
const tools = mine.filter(e => e.type.startsWith('tool.')).map(e => e.type + ':' + e.payload.name)
ok('tools', tools.join() === 'tool.start:write_file,tool.complete:write_file,tool.start:terminal,tool.complete:terminal', tools)
ok('tool result', mine.find(e => e.type === 'tool.complete' && e.payload.name === 'terminal').payload.result.output.trim() === 'hi')
ok('numbered', mine.every((e, i) => e.seq === i + 1), mine.map(e => e.seq))
ok('file is there', fs.readFileSync(h.work + '/a.txt', 'utf8') === 'hi\n')
ok('usage', (await c.call('session.usage', { session_id: a.session_id })).calls === 3)
const since = await c.call('session.events.since', { session_id: a.session_id, last_seen: 3 })
const last = await until(() => c.events.filter(e => e.session_id === a.session_id).at(-1).seq >= 3 + since.count); ok('replay', last && !since.truncated && since.count >= mine.length - 3 && since.events.every((e, i) => (e.params || e).seq === i + 4), [since.count, since.events?.[0]])

// Approval: no, then yes, then for the session
const risky = { steps: [[['terminal', { command: 'rm -rf a.txt && echo gone' }]]], final: 'after' }
c.onask = q => c.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { choice: 'deny' } }))
let from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: plan(risky) })
await c.turn(a.session_id, from)
ok('asked', c.asks.length === 1 && c.asks[0].method === 'approval' && /rm -rf/.test(c.asks[0].params.command), c.asks)
ok('denied', fs.existsSync(h.work + '/a.txt') && c.events.slice(from).some(e => e.type === 'request.cancel'))
c.onask = null; from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: plan(risky) })
const q2 = await until(() => c.asks[1])
const other = await socket(url); await other.event('gateway.ready'); await other.call('client.capabilities', { server_requests: true })
other.send(JSON.stringify({ jsonrpc: '2.0', id: q2.id, result: { choice: 'once' } })); await sleep(150)
ok('a stranger cannot answer', fs.existsSync(h.work + '/a.txt'))
const pend = await c.call('approval.pending', { session_id: a.session_id }); ok('pending', pend.approvals.length === 1)
await c.call('approval.respond', { session_id: a.session_id, choice: 'session', request_id: q2.params.request_id })
await c.turn(a.session_id, from)
ok('allowed', !fs.existsSync(h.work + '/a.txt'))
from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: plan(risky) }); await c.turn(a.session_id, from)
ok('not asked again', c.asks.length === 2, c.asks.length)

// Interrupt, queue, steer
const slow = plan({ final: 'w '.repeat(200), wait: 30 })
from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: slow })
await c.event('message.delta', a.session_id, from)
const t0 = Date.now(); ok('interrupt', (await c.call('session.interrupt', { session_id: a.session_id })).status === 'interrupted')
const e2 = await c.turn(a.session_id, from); ok('interrupted soon', e2?.payload.status === 'interrupted' && Date.now() - t0 < 1000, [e2?.payload, Date.now() - t0])
from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: slow }); await c.event('message.delta', a.session_id, from)
ok('queued', (await c.call('prompt.submit', { session_id: a.session_id, text: plan({ final: 'second' }), queued: true })).status === 'queued')
await c.call('prompt.cancel', { session_id: a.session_id })
ok('busy sends interrupt', (await c.call('prompt.submit', { session_id: a.session_id, text: plan({ final: 'instead' }) })).status === 'queued')
await until(() => c.events.slice(from).filter(e => e.type === 'message.complete').length === 2)
const ends = c.events.slice(from).filter(e => e.type === 'message.complete').map(e => e.payload.status + ':' + e.payload.text.trim().slice(-7))
ok('new prompt takes over', ends[1] === 'complete:instead' && ends[0].startsWith('interrupted'), ends)
from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: plan({ steps: [[['terminal', { command: 'sleep 0.6' }]]], final: 'steered' }) })
await c.event('tool.start', a.session_id, from)
ok('steer', (await c.call('session.steer', { session_id: a.session_id, text: 'mind the gap' })).status === 'queued')
await c.turn(a.session_id, from)
ok('steer reached the model', JSON.stringify(question().body.messages.at(-1)).includes('mind the gap'), question().body.messages.at(-1))

// Clarify
c.asks.length = 0; from = c.events.length; c.onask = q => c.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { answers: { [q.params.questions[0].qid]: JSON.stringify(['red', 'blue']) } } }))
await c.call('prompt.submit', { session_id: a.session_id, text: plan({ steps: [[['clarify', { questions: [{ question: 'Which ones?', choices: ['red', 'blue', 'green'], multi_select: true }] }]]], final: 'ok' }) })
await c.turn(a.session_id, from)
ok('clarify: pick several', c.asks[0]?.params.questions[0].multi_select === true && c.asks[0].params.questions[0].question === 'Which ones?' && JSON.parse(question().body.messages.at(-1).content).responses[0].user_response.join() === 'red,blue', [c.asks[0], question().body.messages.at(-1)])
from = c.events.length; c.asks.length = 0
c.onask = q => c.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { answers: { [q.params.questions[0].qid]: 'blue' } } }))
await c.call('prompt.submit', { session_id: a.session_id, text: plan({ steps: [[['clarify', { questions: [{ question: 'Which?', choices: ['red', 'blue'] }] }]]], final: 'ok' }) })
await c.turn(a.session_id, from)
ok('clarify answer', c.asks.length === 1 && JSON.stringify(question().body.messages.at(-1)).includes('blue'))

// Failure of the model
from = c.events.length
await c.call('prompt.submit', { session_id: a.session_id, text: plan({ status: 400 }) })
const bad = await c.turn(a.session_id, from); ok('error', bad?.payload.status === 'error' && /400/.test(bad.payload.error), bad)

// History, titles, branches, undo, list, resume on another client, delete
const hist = await c.call('session.history', { session_id: a.session_id })
ok('history', hist.messages[0].role === 'user' && hist.count > 10, hist.messages.slice(0, 2))
ok('title', (await c.call('session.title', { session_id: a.session_id, title: 'My work' })).title === 'My work')
const b2 = await c.call('session.branch', { session_id: a.session_id }); ok('branch', b2.title === 'My work #2', b2.title)
ok('title taken', (await c.raw('session.title', { session_id: b2.session_id, title: 'My work' })).error.code === 4022)
ok('undo', (await c.call('session.undo', { session_id: b2.session_id })).removed >= 1)
const list = await c.call('session.list', {}); ok('list', list.sessions.length === 2 && list.sessions.some(x => x.title === 'My work'), list)
const re = await other.call('session.resume', { session_id: a.stored_session_id })
ok('resume joins the live session', re.session_id === a.session_id && re.message_count === hist.count, [re.session_id, re.message_count, hist.count])
from = other.events.length; await c.call('prompt.submit', { session_id: a.session_id, text: plan({ final: 'both' }) })
ok('both clients see it', (await other.turn(a.session_id, from))?.payload.text === 'both')
ok('cannot see foreign ids', (await c.raw('session.history', { session_id: 'nope' })).error.code === 4007)
ok('delete', (await c.call('session.delete', { session_id: b2.stored_session_id })).deleted)
ok('deleted', (await c.call('session.list', {})).sessions.length === 1)

// Settings and models
ok('config.set', await c.call('config.set', { key: 'busy', value: 'queue' }))
ok('config.get', JSON.stringify(await c.call('config.get', { key: 'busy' })).includes('queue'))
const mo = await c.call('model.options', { session_id: a.session_id }); ok('models', JSON.stringify(mo).includes('mock-b'), mo)
ok('model switch', await c.call('config.set', { session_id: a.session_id, key: 'model', value: 'mock-b' }))
from = c.events.length; await c.call('prompt.submit', { session_id: a.session_id, text: plan({ final: 'x' }) }); await c.turn(a.session_id, from)
ok('model used', question().body.model === 'mock-b', question().body.model)
ok('config file keeps its rest', fs.readFileSync(h.dir + '/config.yaml', 'utf8').includes('upstream-secret'))

// Slash commands, completion, attachments
const cat = await c.call('commands.catalog', {}); ok('catalog', cat.pairs.length > 15)
ok('slash', /mock-b/.test(JSON.stringify(await c.call('slash.exec', { session_id: a.session_id, command: 'status' }))))
ok('complete path', JSON.stringify(await c.call('complete.path', { session_id: a.session_id, word: '@' })).includes('items'))
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const im = await c.raw('image.attach_bytes', { session_id: a.session_id, content_base64: png, filename: 'x.png' }); ok('attach', im.result, im)
from = c.events.length; await c.call('prompt.submit', { session_id: a.session_id, text: 'look ' + plan({ final: 'seen' }) }); await c.turn(a.session_id, from)
// Other questions, such as the look back at a chat, may follow it at once.
ok('picture sent', seen.slice(-4).some(x => JSON.stringify(x.body.messages?.at(-1)).includes('data:image/png;base64')), question().body.messages.at(-1))

// REST
for (const p of ['/api/sessions', '/api/config', '/api/config/schema', '/api/env', '/api/model/info', '/api/model/options', '/api/skills', '/api/memory', '/api/logs', '/api/analytics/usage', '/api/profiles', '/api/profiles/projects/tree', '/api/profiles/sessions/sidebar', `/api/sessions/${a.stored_session_id}`, `/api/sessions/${a.stored_session_id}/messages`, '/api/sessions/search?q=first', `/api/fs/list?path=${h.work}`, '/api/tools/toolsets', '/api/sessions/stats']) { const r = await get(p); const b = await r.text(); let v; try { v = JSON.parse(b) } catch { } ; ok('GET ' + p, r.status === 200 && v, [r.status, b.slice(0, 300)]) }
ok('no secret in config', !(await (await get('/api/config')).text()).includes('upstream-secret'))
ok('missing part', (await get('/api/cloud/status')).status === 501)
ok('put env', (await get('/api/env', { method: 'PUT', body: JSON.stringify({ key: 'TAVILY_API_KEY', value: 'tv-abcdefghijklmnop' }) })).status === 200 && fs.readFileSync(h.dir + '/.env', 'utf8').includes('tv-abcdefghijklmnop') && (WIN || (fs.statSync(h.dir + '/.env').mode & 0o77) === 0))
ok('env is masked', !(await (await get('/api/env')).text()).includes('tv-abcdefghijklmnop'))
ok('env cannot inject', (await get('/api/env', { method: 'PUT', body: JSON.stringify({ key: 'A B', value: 'x' }) })).status === 400 && (await get('/api/env', { method: 'PUT', body: JSON.stringify({ key: 'OK_X', value: 'x\nEVIL=1' }) })).status === 400 || !/^EVIL=1/m.test(fs.readFileSync(h.dir + '/.env', 'utf8')))
ok('secret files stay shut', (await get(`/api/fs/read-text?path=${h.dir}/.env`)).status >= 400)
ok('patch title', (await get(`/api/sessions/${a.stored_session_id}`, { method: 'PATCH', body: '{"title":"Renamed"}' })).status === 200)

const rc = (method, path, body) => c.call('rest.call', { method, path, ...(body ? { body } : {}) })
const rs = await rc('GET', '/api/sessions'); ok('rest.call reads', rs.status === 200 && Array.isArray(rs.body.sessions), rs)
ok('rest.call writes', (await rc('PATCH', `/api/sessions/${a.stored_session_id}`, { title: 'By wire' })).status === 200)
ok('rest.call keeps secret files shut', (await rc('GET', `/api/fs/read-text?path=${h.dir}/.env`)).status >= 400)
ok('rest.call refuses other paths', (await c.raw('rest.call', { method: 'GET', path: 'http://example.com/' })).error || (await rc('GET', '/etc/passwd')).status >= 400)
from = c.events.length; await c.call('prompt.submit', { session_id: a.session_id, text: 'muse ' + plan({ think: 'deep thought', final: 'mused' }) }); await c.turn(a.session_id, from)
const back = await c.call('session.resume', { session_id: a.stored_session_id }); ok('resume has the thinking', back.messages.some(m => m.role === 'assistant' && m.reasoning_content === 'deep thought'), back.messages.at(-1))

// Many at once
const many = await Promise.all(Array.from({ length: 24 }, () => socket(url)))
const starts = Date.now()
const outs = await Promise.all(many.map(async (k, i) => { const x = await k.call('session.create', { cwd: h.work }); await k.call('prompt.submit', { session_id: x.session_id, text: plan({ steps: [[['terminal', { command: `sleep 0.3; echo n${i}` }]]], final: `answer ${i}` }) }); return (await k.turn(x.session_id))?.payload.text }))
ok('24 sessions at once', outs.every((x, i) => x === `answer ${i}`), outs); const took = Date.now() - starts
ok('in parallel', took < (WIN ? 30000 : 4000), took); console.log('24 sessions with a 0.3 s command each:', took, 'ms')
ok('events stay apart', many.every(k => new Set(k.events.filter(e => e.session_id).map(e => e.session_id)).size === 1))
many.forEach(k => k.ws.close())

// The end
from = c.events.length; await c.call('prompt.submit', { session_id: a.session_id, text: slow }); await c.event('message.delta', a.session_id, from)
s.kill('SIGTERM'); const end = await Promise.race([s.gone, sleep(5000).then(() => 'slow')]); ok('ends on SIGTERM', end !== 'slow', [end, s.err])
if (end === 'slow') s.kill('SIGKILL'); if (s.err.trim()) console.log('stderr:', s.err.slice(0, 1500))
m.close(); m.closeAllConnections(); done()
