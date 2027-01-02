// Fast mode, Ultrafast, the levels of thinking and the model list of a ChatGPT plan, over the calls of the desktop app.
import { start, until, socket, ok, done, PORT } from './lib.mjs'
import { plan, plan_home } from './planlist.mjs'
import fs from 'node:fs'; import path from 'node:path'
const TOKEN = 'test-token-0123456789', to = await plan(PORT + 1), h = await plan_home('speed', to)
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { ...to.env, HERMES_DASHBOARD_SESSION_TOKEN: TOKEN })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out))
if (!line) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`)
await c.event('gateway.ready'); await c.call('client.capabilities', { server_requests: true })
const call = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }
const ask = async (sid, text) => { const from = c.events.length, n = to.asked.length; await c.call('prompt.submit', { session_id: sid, text }); await c.turn(sid, from); return to.asked.slice(n).find(j => JSON.stringify(j.input).includes(text)) }
const info = sid => c.events.filter(e => e.type === 'session.info' && e.session_id === sid).at(-1)?.payload
const config = () => fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8')

const mo = await call('model.options'), row = mo.providers?.find(p => p.slug === 'openai-codex'), caps = row?.capabilities || {}
ok('list: a model for new clients is there, hidden ones are not', row?.models.join() === 'gpt-6.2-sol,gpt-6.2-sol-900k,gpt-6-sol,gpt-6-sol-900k,gpt-5.3-codex', row)
ok('list: asked as a new client', to.lists[0] === '99.0.0', to.lists)
ok('caps: gpt-6.2-sol has both speeds and low to max', caps['gpt-6.2-sol']?.fast && caps['gpt-6.2-sol'].ultrafast && caps['gpt-6.2-sol'].reasoning_efforts.join() === 'low,medium,high,xhigh,max' && !caps['gpt-6.2-sol'].can_disable_reasoning, caps)
ok('caps: gpt-6-sol has Fast only', caps['gpt-6-sol']?.fast && !caps['gpt-6-sol'].ultrafast && caps['gpt-6-sol'].can_disable_reasoning, caps)
ok('caps: a codex model has none', caps['gpt-5.3-codex'] && !caps['gpt-5.3-codex'].fast, caps)

const a = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id, b = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id
let j = await ask(a, 'one'); ok('normal: no tier is sent', j && !('service_tier' in j), j)
ok('the window is that of the plan', info(a).usage?.context_max === 500000, info(a).usage)
ok('fast: set for one chat', (await call('config.set', { session_id: a, key: 'fast', value: 'fast' })).scope === 'session' && info(a).fast === true && info(a).service_tier === 'priority' && !config().includes('service_tier'), info(a))
j = await ask(a, 'two'); ok('fast: sent as priority', j?.service_tier === 'priority', j?.service_tier)
j = await ask(b, 'three'); ok('fast: the other chat is as it was', j && !('service_tier' in j), j?.service_tier)
await call('config.set', { session_id: a, key: 'fast', value: 'ultrafast' }); await call('config.set', { session_id: a, key: 'reasoning', value: 'max' })
j = await ask(a, 'four'); ok('ultrafast and max are sent', j?.service_tier === 'ultrafast' && j.reasoning.effort === 'max', j && [j.service_tier, j.reasoning])
ok('get: says the speed and what there is', (await call('config.get', { session_id: a, key: 'fast' })).value === 'ultrafast' && (await call('config.get', { session_id: a, key: 'fast' })).available?.length === 2)
await call('config.set', { session_id: a, key: 'model', value: 'gpt-6-sol --provider openai-codex' })
j = await ask(a, 'five'); ok('a model without Ultrafast gets Fast', j?.model === 'gpt-6-sol' && j.service_tier === 'priority', j && [j.model, j.service_tier])
await call('config.set', { session_id: a, key: 'model', value: 'gpt-5.3-codex --provider openai-codex' })
j = await ask(a, 'six'); ok('a model without tiers gets none', j?.model === 'gpt-5.3-codex' && !('service_tier' in j), j && [j.model, j.service_tier])
const no = await call('config.set', { session_id: a, key: 'fast', value: 'fast' }); ok('and refuses the switch', no.code === 4002 && /not available/.test(no.error), no)
ok('off works everywhere', (await call('config.set', { session_id: a, key: 'fast', value: 'normal' })).value === 'normal' && info(a).fast === false)
ok('an unknown word is refused', (await call('config.set', { session_id: b, key: 'fast', value: 'warp' })).code === 4002)
// Fast for all, and one chat that goes back to normal
await call('config.set', { key: 'fast', value: 'fast' }); ok('for all: kept in the settings', /service_tier: "?fast/.test(config()), config())
const d = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id
j = await ask(d, 'seven'); ok('for all: a new chat has it', j?.service_tier === 'priority', j?.service_tier)
await call('config.set', { session_id: d, key: 'fast', value: 'normal' }); j = await ask(d, 'eight'); ok('for all: a chat can leave it', j && !('service_tier' in j), j?.service_tier)
const e = (await c.call('session.create', { cwd: h.work, source: 'desktop', fast: true, service_tier: 'ultrafast' })).session_id
j = await ask(e, 'nine'); ok('a chat can start with it', j?.service_tier === 'ultrafast', j?.service_tier)
const sl = await call('slash.exec', { session_id: b, command: '/fast ultra' }); ok('/fast ultra', /Ultrafast mode is on/.test(JSON.stringify(sl)), sl)
s.kill(); to.close(); fs.rmSync(h.dir, { recursive: true, force: true, maxRetries: 5 }); done()
