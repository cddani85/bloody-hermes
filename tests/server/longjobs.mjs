// What keeps long jobs quick on a ChatGPT plan: one label for the cache of a conversation, and edits over several files in one step.
import { start, ok, done, PORT } from './lib.mjs'
import { plan, plan_home } from './planlist.mjs'
import fs from 'node:fs'; import path from 'node:path'
const both = '*** Begin Patch\n*** Update File: a.py\n@@\n-x = 1\n+x = 2\n*** Update File: b.py\n@@\n-y = 1\n+y = 2\n*** Add File: c.py\n+z = 3\n*** End Patch'
const script = { change: { steps: [[['read_file', { path: 'a.py' }], ['read_file', { path: 'b.py' }]], [['patch', { patch: both }]]], final: 'changed' } }
const to = await plan(PORT + 1, script), h = await plan_home('longjobs', to)
fs.writeFileSync(path.join(h.work, 'a.py'), 'x = 1\n'); fs.writeFileSync(path.join(h.work, 'b.py'), 'y = 1\n'); fs.writeFileSync(path.join(h.work, 'pyproject.toml'), '[project]\nname = "t"\n')
const run = async (...a) => { const p = start(h, a, to.env); p.stdin.end(); await p.gone; return p }, read = f => { try { return fs.readFileSync(path.join(h.work, f), 'utf8') } catch { return '' } }
let p = await run('-z', 'change both', '--yolo')
ok('one patch changes three files', /changed/.test(p.out) && read('a.py') === 'x = 2\n' && read('b.py') === 'y = 2\n' && read('c.py').trim() === 'z = 3', [p.out, p.err, read('a.py'), read('b.py'), read('c.py'), to.asked.at(-1)?.input?.at(-1)])
const ids = to.heads.map(x => x.session_id), keys = to.asked.map(x => x.prompt_cache_key)
ok('every request of a conversation has the same label', ids.length === 3 && ids[0] && new Set(ids).size === 1, ids)
ok('and the same cache key, in the header too', keys[0] && new Set(keys).size === 1 && to.heads.every((x, i) => x['x-client-request-id'] === keys[i]), [keys, to.heads[0]])
const grows = to.asked.every((x, i) => !i || JSON.stringify(x.input).startsWith(JSON.stringify(to.asked[i - 1].input).slice(0, -1)))
ok('a request only adds to the one before', grows && new Set(to.asked.map(x => JSON.stringify([x.instructions, x.tools]))).size === 1)
const t = to.asked[0].tools.find(x => x.name === 'patch'), s = to.asked[0].instructions
ok('GPT is told about whole patches', /V4A patch/.test(t.description) && /Begin Patch/.test(t.parameters.properties.patch.description) && t.parameters.required.length === 0, t)
ok('in the instructions too', /Edit format: .*V4A diff/.test(s) && /batch them/.test(s), s)
ok('nobody waits for this run', /The outcome of the task counts/.test(s) && !/The user wants the outcome/.test(s), s)
ok('nothing of ours leaks into the request', !/bhermes_/.test(JSON.stringify(to.asked)))
p = await run('-z', 'hi'); ok('another conversation has another label', to.heads.at(-1).session_id && to.heads.at(-1).session_id !== ids[0] && to.asked.at(-1).prompt_cache_key !== keys[0])
to.close(); fs.rmSync(h.dir, { recursive: true, force: true, maxRetries: 5 }); done()
