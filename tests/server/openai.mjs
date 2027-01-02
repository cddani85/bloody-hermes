// The OpenAI-compatible server (`bhermes api-server`), end to end.
import { model, home, start, until, ok, done, sleep, PORT, seen } from './lib.mjs'
import fs from 'node:fs'
const MP = PORT + 11, AP = PORT + 12, KEY = 'api-key-0123456789abcdef'
const m = await model(MP), h = home('api', MP)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
for (const [name, args, env] of [['no key', [], {}], ['weak key', [], { API_SERVER_KEY: 'short' }]]) {
  const p = start(h, ['api-server', '--port', String(AP), ...args], env)
  const code = await Promise.race([p.gone, sleep(3000).then(() => 'runs')]); ok('refuses with ' + name, code !== 'runs' && code !== 0, [code, p.err]); if (code === 'runs') p.kill()
}
const s = start(h, ['api-server', '--port', String(AP)], { API_SERVER_KEY: KEY })
const base = `http://127.0.0.1:${AP}`
if (!await until(async () => { try { return (await fetch(base + '/health')).ok } catch { } })) { console.log(s.out, s.err); process.exit(1) }
const call = (p, body, headers = {}, method) => fetch(base + p, { method: method || (body ? 'POST' : 'GET'), body: body && JSON.stringify(body), headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json', ...headers } })
const js = async (...a) => (await call(...a)).json()
const sse = async r => (await r.text()).split('\n\n').filter(x => x && !x.startsWith(':')).map(b => { const o = {}; for (const l of b.split('\n')) { const i = l.indexOf(': '); if (i > 0) o[l.slice(0, i)] = l.slice(i + 2) } try { o.json = JSON.parse(o.data) } catch { } return o })

ok('no key', (await fetch(base + '/v1/models')).status === 401)
ok('wrong key', (await call('/v1/models', null, { authorization: 'Bearer no' })).status === 401)
ok('foreign origin', (await call('/v1/models', null, { origin: 'https://evil.com' })).status === 403)
ok('models', (await js('/v1/models')).data[0].id === 'hermes-agent')
ok('bad JSON', (await fetch(base + '/v1/chat/completions', { method: 'POST', body: '{', headers: { authorization: 'Bearer ' + KEY } })).status === 400)
ok('no messages', (await call('/v1/chat/completions', { messages: [] })).status === 400)

// Chat
const ask = (text, more = {}) => ({ model: 'hermes-agent', messages: [{ role: 'system', content: 'Be a pirate.' }, { role: 'user', content: 'earlier' }, { role: 'assistant', content: 'yes' }, { role: 'user', content: text }], ...more })
let r = await call('/v1/chat/completions', ask(plan({ steps: [[['terminal', { command: 'echo hey' }]]], final: 'It said hey.' })))
let b = await r.json()
ok('chat', b.choices?.[0].message.content === 'It said hey.' && b.choices[0].finish_reason === 'stop' && b.usage.total_tokens > 0, b)
const sent = seen.at(-1).body.messages
ok('chat history and system', sent.some(x => x.role === 'system' && JSON.stringify(x).includes('Be a pirate.')) && sent.some(x => x.content === 'earlier') && sent.some(x => x.role === 'tool' && x.content.includes('hey')), sent.map(x => x.role))
let ev = await sse(await call('/v1/chat/completions', ask(plan({ steps: [[['terminal', { command: 'echo hey' }]]], final: 'one two three', think: 'hmm' }), { stream: true, stream_options: { include_usage: true } })))
ok('chat stream', ev.filter(e => !e.event).map(e => e.json?.choices?.[0]?.delta?.content || '').join('') === 'one two three' && ev.at(-1).data === '[DONE]', ev)
ok('tool progress', ev.filter(e => e.event === 'hermes.tool.progress').map(e => e.json.status).join() === 'running,completed')
ok('stream finish', ev.some(e => e.json?.choices?.[0]?.finish_reason === 'stop') && ev.some(e => e.json?.usage?.total_tokens))
const h1 = { 'x-hermes-session-id': 'my-session' }
await js('/v1/chat/completions', { messages: [{ role: 'user', content: 'remember 42 ' + plan({ final: 'noted' }) }] }, h1)
r = await call('/v1/chat/completions', { messages: [{ role: 'user', content: 'what? ' + plan({ final: 'forty-two' }) }] }, h1); b = await r.json()
ok('session header', r.headers.get('x-hermes-session-id') === 'my-session' && JSON.stringify(seen.at(-1).body.messages).includes('remember 42'), b)
ok('bad session header', (await call('/v1/chat/completions', ask('x'), { 'x-hermes-session-id': '../etc' })).status === 400)
fs.writeFileSync(h.work + '/keep.txt', 'x')
const rm = { steps: [[['terminal', { command: 'rm -rf keep.txt' }]]], final: 'tried' }
b = await js('/v1/chat/completions', ask(plan(rm))); ok('nobody to ask, so no', fs.existsSync(h.work + '/keep.txt') && b.choices[0].message.content === 'tried', b)
r = await call('/v1/chat/completions', ask(plan({ status: 400 }))); ok('model failure', r.status === 502, [r.status, await r.text()])

// Responses
b = await js('/v1/responses', { input: 'first thing ' + plan({ final: 'one' }), instructions: 'Speak Dutch.' })
ok('response', b.object === 'response' && b.status === 'completed' && b.output.at(-1).content[0].text === 'one', b)
ok('response kept', (await js('/v1/responses/' + b.id)).id === b.id)
const c = await js('/v1/responses', { input: 'next ' + plan({ final: 'two' }), previous_response_id: b.id })
let msgs = JSON.stringify(seen.at(-1).body.messages); ok('chained', c.status === 'completed' && msgs.includes('first thing') && msgs.includes('Speak Dutch.'), c)
await js('/v1/responses', { input: 'fork ' + plan({ final: 'three' }), previous_response_id: b.id })
msgs = JSON.stringify(seen.at(-1).body.messages); ok('chained from an older one', msgs.includes('first thing') && !msgs.includes('next '))
ok('unknown response', (await call('/v1/responses', { input: 'x', previous_response_id: 'resp_no' })).status === 404)
ev = await sse(await call('/v1/responses', { stream: true, input: plan({ steps: [[['terminal', { command: 'echo a' }]]], final: 'x y', think: 'mm' }) }))
const kinds = ev.map(e => e.event)
ok('response stream', kinds[0] === 'response.created' && kinds.at(-1) === 'response.completed' && ev.filter(e => e.event === 'response.output_text.delta').map(e => e.json.delta).join('') === 'x y', kinds)
ok('numbered', ev.every((e, i) => e.json.sequence_number === i), ev.map(e => e.json?.sequence_number))
ok('items', ev.at(-1).json.response.output.map(x => x.type).join() === 'reasoning,function_call,function_call_output,message', ev.at(-1).json.response.output)
ok('delete response', (await (await call('/v1/responses/' + b.id, null, {}, 'DELETE')).json()).deleted && (await call('/v1/responses/' + b.id)).status === 404)

// Runs
b = await js('/v1/runs', { input: plan(rm) }, { 'idempotency-key': 'k1' }); ok('run', b.status === 'started' && b.run_id, b)
ok('same key, same run', (await js('/v1/runs', { input: plan(rm) }, { 'idempotency-key': 'k1' })).run_id === b.run_id)
ok('same key, other body', (await call('/v1/runs', { input: 'other' }, { 'idempotency-key': 'k1' })).status === 409)
const events = call(`/v1/runs/${b.run_id}/events`).then(sse)
const w = await until(async () => { const x = await js('/v1/runs/' + b.run_id); return x.status === 'waiting_for_approval' && x }); ok('waits for approval', w?.approval?.command.includes('rm -rf'), w)
ok('bad choice', (await call(`/v1/runs/${b.run_id}/approval`, { choice: 'perhaps' })).status === 400)
ok('approve', (await js(`/v1/runs/${b.run_id}/approval`, { choice: 'once' })).resolved === 1)
ev = await events; ok('run events', ev.some(e => e.json?.event === 'approval.request') && ev.at(-1).json.event === 'run.completed' && ev.at(-1).json.output === 'tried', ev)
ok('approved', !fs.existsSync(h.work + '/keep.txt'))
ok('events again', (await sse(await call(`/v1/runs/${b.run_id}/events`))).at(-1).json.event === 'run.completed')
b = await js('/v1/runs', { input: plan({ final: 'w '.repeat(200), wait: 30 }) }); await sleep(300)
ok('stop', (await js(`/v1/runs/${b.run_id}/stop`, {})).status === 'stopping')
ok('stopped', await until(async () => (await js('/v1/runs/' + b.run_id)).status === 'cancelled', 2000), await js('/v1/runs/' + b.run_id))

// A client that leaves ends its turn
const ac = new AbortController(); const gone = await fetch(base + '/v1/chat/completions', { method: 'POST', signal: ac.signal, headers: { authorization: 'Bearer ' + KEY, 'x-hermes-session-id': 'leaver' }, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: plan({ final: 'w '.repeat(300), wait: 30 }) }] }) })
await gone.body.getReader().read(); ac.abort(); const t0 = Date.now()
await js('/v1/chat/completions', { messages: [{ role: 'user', content: plan({ final: 'x' }) }] }, { 'x-hermes-session-id': 'leaver' }); ok('leaving stops the turn', Date.now() - t0 < 2500, Date.now() - t0)

// Sessions
b = await js('/api/sessions', { title: 'Api one' }); const id = b.session.id; ok('session', b.session.title === 'Api one', b)
b = await js(`/api/sessions/${id}/chat`, { message: plan({ final: 'hello' }) }); ok('session chat', b.message?.content === 'hello', b)
ev = await sse(await call(`/api/sessions/${id}/chat/stream`, { message: plan({ steps: [[['terminal', { command: 'echo a' }]]], final: 'hi you' }) }))
ok('session stream', ev.map(e => e.event).join().startsWith('run.started,message.started') && ev.at(-1).event === 'done' && ev.some(e => e.event === 'tool.completed'), ev.map(e => e.event))
ok('session messages', (await js(`/api/sessions/${id}/messages`)).data.length === 6)
ok('fork', (await js(`/api/sessions/${id}/fork`, {})).session.message_count === 6)
ok('delete', (await (await call('/api/sessions/' + id, null, {}, 'DELETE')).json()).deleted && (await call('/api/sessions/' + id)).status === 404)
{ const go = (input, key) => call('/v1/runs', { input, session_id: 'twice' }, key ? { 'idempotency-key': key } : {}).then(r => r.json())
await go(plan({ steps: [[['terminal', { command: 'sleep 1' }]]], final: 'ok' }))
const two = await Promise.all([go('once please', 'key-1'), go('once please', 'key-1')])
ok('runs: asked twice while the session is busy, done once', two[0].run_id === two[1].run_id && two.filter(x => x.replayed).length === 1, two) }
const job = (await (await call('/api/jobs', { prompt: 'say hi', schedule: 'every 2h', name: 'hi' })).json()).job
ok('jobs: made and listed', job?.name === 'hi' && (await (await call('/api/jobs')).json()).jobs.length === 1, job)

// Limits. What ran before may take a moment to end.
await sleep(1500)
const ten = await Promise.all(Array.from({ length: 14 }, () => call('/v1/runs', { input: plan({ final: 'w '.repeat(160), wait: 50 }) })))
ok('ten at most', ten.filter(x => x.status === 202).length === 10 && ten.filter(x => x.status === 429).length === 4, ten.map(x => x.status))
if (s.err.trim()) console.log('stderr:', s.err.slice(0, 1000))
s.kill('SIGTERM'); ok('ends', await Promise.race([s.gone.then(() => 1), sleep(5000)])); m.close(); m.closeAllConnections(); done()
