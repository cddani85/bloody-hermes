// `bhermes acp` and `bhermes serve --stdio`, driven as an editor and a desktop shell would.
import { model, home, start, until, ok, done, sleep, PORT, seen, Rpc, WIN } from './lib.mjs'
import { pathToFileURL } from 'node:url'; import fs from 'node:fs'
const MP = PORT + 21, m = await model(MP), h = home('acp', MP)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
function pipe(p) { const c = new Rpc(s => p.stdin.write(s + '\n')); c.notes = []; let b = ''; p.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); const v = JSON.parse(l); if (v.method === 'session/update') c.notes.push(v.params); else c.take(l) } }); return c }
const p = start(h, ['acp']), c = pipe(p), kinds = from => c.notes.slice(from).map(n => n.update.sessionUpdate)
const said = from => c.notes.slice(from).filter(n => n.update.sessionUpdate === 'agent_message_chunk').map(n => n.update.content.text).join('')
const i = await c.call('initialize', { protocolVersion: 1, clientCapabilities: {} }); ok('initialize', i.protocolVersion === 1 && i.agentCapabilities.loadSession, i)
ok('unknown', (await c.raw('nope', {})).error.code === -32601)
ok('bad folder', (await c.raw('session/new', { cwd: '/no/such', mcpServers: [] })).error)
const n = await c.call('session/new', { cwd: h.work, mcpServers: [] }); const sid = n.sessionId
ok('new', sid && n.models.currentModelId === 'mock-a' && n.modes.currentModeId === 'default', n)
ok('commands', await until(() => c.notes.find(x => x.update.sessionUpdate === 'available_commands_update')))
const prompt = (...parts) => c.raw('session/prompt', { sessionId: sid, prompt: parts.map(x => typeof x === 'string' ? { type: 'text', text: x } : x) })
const answer = id => q => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { outcome: id ? { outcome: 'selected', optionId: id } : { outcome: 'cancelled' } } }) + '\n')
let from = c.notes.length
let r = await prompt(plan({ steps: [[['terminal', { command: 'echo hey' }]]], final: 'Done here.', think: 'hm' }))
ok('prompt', r.result?.stopReason === 'end_turn' && said(from) === 'Done here.', [r, said(from)])
ok('updates', ['agent_thought_chunk', 'tool_call', 'tool_call_update', 'usage_update'].every(k => kinds(from).includes(k)), kinds(from))
// Edits ask first
c.onask = answer('deny'); const write = { steps: [[['write_file', { path: 'e.txt', content: 'e' }]]], final: 'end' }
await prompt(plan(write)); ok('edit refused', c.asks.length === 1 && c.asks[0].params.toolCall.content[0].type === 'diff' && !fs.existsSync(h.work + '/e.txt'), c.asks)
c.onask = answer('allow_once'); await prompt(plan(write)); ok('edit allowed', fs.existsSync(h.work + '/e.txt'))
await c.call('session/set_mode', { sessionId: sid, modeId: 'accept_edits' }); await prompt(plan(write)); ok('accept edits', c.asks.length === 2, c.asks.length)
await prompt(plan({ steps: [[['write_file', { path: h.work + '/.env', content: 'e' }]]], final: 'end' })); ok('a delicate file still asks', c.asks.length === 3, c.asks.length)
fs.mkdirSync(h.dir + '/outside'); fs.symlinkSync(h.dir + '/outside', h.work + '/link'); fs.symlinkSync(h.dir + '/outside/new', h.work + '/dangling')
for (const x of ['link/f', 'dangling']) { const had = c.asks.length; c.onask = answer('deny'); await prompt(plan({ steps: [[['write_file', { path: x, content: 'e' }]]], final: 'end' })); ok('a link out of the workspace asks: ' + x, c.asks.length === had + 1) }
c.asks.length = 3; c.onask = answer(null); await prompt(plan({ steps: [[['terminal', { command: 'rm -rf e.txt' }]]], final: 'end' })); ok('command refused', c.asks.length === 4 && fs.existsSync(h.work + '/e.txt'))
c.onask = answer('allow_once'); await prompt(plan({ steps: [[['terminal', { command: 'rm -rf e.txt' }]]], final: 'end' })); ok('command allowed', !fs.existsSync(h.work + '/e.txt'))
// Cancel
from = c.notes.length; const long = prompt(plan({ final: 'w '.repeat(200), wait: 30 })); await until(() => kinds(from).includes('agent_message_chunk'))
p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: sid } }) + '\n'); const t0 = Date.now()
ok('cancel', (await long).result?.stopReason === 'cancelled' && Date.now() - t0 < 1500)
// Attachments, slash, model
fs.writeFileSync(h.work + '/note.txt', 'the secret word is plum')
// The agent may ask about its memory in between, so the last request need not be this one.
let sent = seen.length; const asked = w => seen.slice(sent).some(x => JSON.stringify(x.body.messages?.at(-1) ?? '').includes(w))
await prompt('see ' + plan({ final: 'k' }), { type: 'resource_link', name: 'note.txt', uri: pathToFileURL(h.work + '/note.txt').href }); ok('linked file', asked('plum'))
from = c.notes.length; await prompt('/status'); ok('slash', said(from).length > 10, said(from))
await c.call('session/set_model', { sessionId: sid, modelId: 'mock-b' }); sent = seen.length; await prompt(plan({ final: 'k' })); ok('model', seen.slice(sent).some(x => x.body.model === 'mock-b'))
const two = await c.call('session/new', { cwd: h.work, mcpServers: [] })
ok('list', (await c.call('session/list', {})).sessions.some(x => x.sessionId === sid))
const f = await c.call('session/fork', { sessionId: sid, cwd: h.work }); ok('fork', f.sessionId && f.sessionId !== sid, f)
ok('closed', await c.call('session/close', { sessionId: two.sessionId }) && (await c.raw('session/prompt', { sessionId: two.sessionId, prompt: [{ type: 'text', text: 'x' }] })).error)
if (p.err.trim()) console.log('stderr:', p.err.slice(0, 1000))
p.stdin.end(); ok('ends with its input', await Promise.race([p.gone.then(() => 1), sleep(5000)])); p.kill('SIGKILL')
// A new process loads the old session
const p2 = start(h, ['acp']), c2 = pipe(p2); await c2.call('initialize', { protocolVersion: 1 }); await c2.call('session/load', { sessionId: sid, cwd: h.work, mcpServers: [] })
const k2 = c2.notes.map(x => x.update.sessionUpdate); ok('load replays', ['user_message_chunk', 'agent_message_chunk', 'tool_call', 'tool_call_update'].every(k => k2.includes(k)) && c2.notes.find(x => x.update.sessionUpdate === 'agent_message_chunk').update.content.text === 'Done here.', k2)
p2.stdin.end(); await Promise.race([p2.gone, sleep(3000)]); p2.kill('SIGKILL')

// JSON-RPC over standard input and output
const d = start(h, ['serve', '--stdio']), e = pipe(d); ok('stdio ready', await e.event('gateway.ready'), [d.out, d.err])
const a = await e.call('session.create', { cwd: h.work }); await e.call('prompt.submit', { session_id: a.session_id, text: plan({ final: 'over a pipe' }) }); ok('stdio turn', (await e.turn(a.session_id))?.payload.text === 'over a pipe')
d.stdin.end(); ok('stdio ends', await Promise.race([d.gone.then(() => 1), sleep(5000)]), d.err); d.kill('SIGKILL')
m.close(); m.closeAllConnections(); done()
