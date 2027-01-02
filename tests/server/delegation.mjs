// How subagents get their model: named routes, other agents, and the page that edits them.
import { model, home, start, until, socket, ok, done, seen, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 9, TOKEN = 'test-token-0123456789'
await model(MP)
const h = home('deleg', MP), url = `http://127.0.0.1:${MP}/v1`, ada = path.join(h.dir, 'profiles', 'ada'); fs.mkdirSync(ada, { recursive: true })
fs.writeFileSync(path.join(ada, 'config.yaml'), `model:\n  default: mock-ada\n  base_url: ${url}\n  api_key: ada-key\n`); fs.writeFileSync(path.join(ada, 'SOUL.md'), 'I am Ada, a careful reader.')
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }); const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out, s.err); process.exit(1) }
const ask = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${l[1]}/api/delegation/${p}`, { method: m, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, ...await r.json() } }
const c = await socket(`ws://127.0.0.1:${l[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')
const turn = async text => { const { session_id: sid } = await c.call('session.create', { cwd: h.work }); const n = seen.length; await c.call('prompt.submit', { session_id: sid, text }); const e = await c.event('message.complete', sid); return { e, get calls() { return seen.slice(n) } } }
const plan = (args, final = 'all done') => `go {{${JSON.stringify({ steps: [[['delegate_task', args]]], final }).slice(1, -1)}}}`

let r = await ask('GET', 'routing'); ok('as it comes', r.configured === 'default' && r.backends.length === 3 && r.model_map.options.length === 0 && r.profiles.join() === 'default,ada' && r.blocked_reason === null, r)
const fast = { name: 'fast', description: 'Short jobs', base_url: url, model: 'mock-fast', api_key: 'fast-route-key-123456', reasoning_effort: 'low' }, deep = { name: 'deep', description: 'Hard jobs', provider: 'custom', base_url: url, model: 'mock-deep', api_key: 'deep-route-key-123456', fallback_providers: [{ provider: 'openrouter', model: 'spare', api_key: 'spare-route-key-123456' }] }
const bad = async (o, d) => (await ask('PUT', 'backends/model_map', { options: o, default: d })).status === 400
ok('a route is whole', await bad([{ ...fast, description: '' }]) && await bad([{ ...fast, model: '' }]) && await bad([{ ...fast, base_url: '' }]) && await bad([{ ...fast, base_url: 'file:///x' }]) && await bad([{ ...fast, reasoning_effort: 'huge' }]) && await bad([fast, fast]) && await bad([fast], 'nope'))
ok('kept', (await ask('PUT', 'backends/model_map', { options: [fast, deep], default: 'fast' })).ok && (await ask('PUT', 'backend', { backend: 'model_map' })).backend === 'model_map')
ok('a backend that is not there', (await ask('PUT', 'backend', { backend: 'magic' })).status === 409)
r = await ask('GET', 'routing'); ok('keys are not shown', r.configured === 'model_map' && !JSON.stringify(r).includes('key-123456') && r.model_map.options[0].api_key.endsWith('3456') && r.model_map.default === 'fast', r)
const [f2, d2] = r.model_map.options
ok('and stay when they come back as shown', (await ask('PUT', 'backends/model_map', { options: [{ ...f2, name: 'quick', original_name: 'fast' }, d2], default: 'quick' })).ok && fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8').includes('fast-route-key-123456') && fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8').includes('spare-route-key-123456'))
ok('but not for another address', await bad([{ ...d2, base_url: 'http://evil.example/v1' }]) && await bad([{ ...d2, fallback_providers: [{ ...d2.fallback_providers[0], provider: 'deepseek' }] }]))

r = await turn(plan({ tasks: [{ goal: 'count to ten' }, { goal: 'think hard', route: 'deep' }] })); const by = m => r.calls.filter(x => x.body.model === m)
const tool = by('mock-a')[0]?.body.tools.find(t => t.function.name === 'delegate_task'), text = JSON.stringify(tool)
ok('the agent sees names and words, no models', text.includes('"route"') && text.includes('Hard jobs') && text.includes('quick') && !text.includes('mock-deep') && !text.includes('key-1234'))
await until(() => by('mock-fast').length && by('mock-deep').length)
ok('each task on its route', by('mock-fast').length === 1 && by('mock-fast')[0].auth === 'Bearer fast-route-key-123456' && by('mock-deep').length === 1 && by('mock-deep')[0].auth === 'Bearer deep-route-key-123456', r.calls.map(x => [x.body.model, x.auth]))
r = await turn(plan({ goal: 'x', tasks: [{ goal: 'x', route: 'nope' }] })); ok('a name that is not there is said', JSON.stringify(r.calls.map(x => x.body.messages)).includes('There is no route'), r.calls.at(-1)?.body.messages.at(-1))

ok('only agents that are there', (await ask('PUT', 'backends/profile_routes', { profiles: [{ name: 'eve', description: 'x' }] })).status === 400 && (await ask('PUT', 'backends/profile_routes', { profiles: [{ name: 'ada', description: '' }] })).status === 400)
ok('other agents', (await ask('PUT', 'backends/profile_routes', { profiles: [{ name: 'ada', description: 'Reads papers' }] })).ok && (await ask('PUT', 'backend', { backend: 'profile_routes' })).ok)
r = await turn(plan({ tasks: [{ goal: 'read it', profile: 'ada' }, { goal: 'do it' }] })); await until(() => by('mock-ada').length)
ok('one works as Ada, with her key and her words', by('mock-ada')[0]?.auth === 'Bearer ada-key' && JSON.stringify(by('mock-ada')[0].body.messages[0]).includes('careful reader') && by('mock-a').some(x => x.auth === 'Bearer upstream-secret' && JSON.stringify(x.body.messages).includes('do it')), r.calls.map(x => [x.body.model, x.auth]))
ok('of each agent its own', (await ask('GET', 'routing?profile=ada')).configured === 'default' && (await ask('GET', 'routing?profile=eve')).status === 404)
ok('and back', (await ask('PUT', 'backend', { backend: 'default' })).ok && (await ask('GET', 'routing')).configured === 'default')
done()
