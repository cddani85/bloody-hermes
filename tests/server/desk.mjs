// The screens of Hermes Desktop: one call with a real effect for each group that the server connects.
import { model, home, start, until, socket, ok, done, sleep, PORT, seen, plain, WIN } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
const MP = PORT + 3, TOKEN = 'test-token-0123456789'
const m = await model(MP), h = home('desk', MP, 'checkpoints:\n  enabled: true\nproviders:\n  box:\n    base_url: http://127.0.0.1:' + MP + '/v1\n    model: mock-b\n    api_key: box-secret-key-1\n')
fs.mkdirSync(path.join(h.dir, 'profiles/work'), { recursive: true }); fs.copyFileSync(path.join(h.dir, 'config.yaml'), path.join(h.dir, 'profiles/work/config.yaml'))
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out))
if (!line) { console.log(s.out, s.err); process.exit(1) }
const base = `http://127.0.0.1:${line[1]}`
const rest = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t) } catch { j = { text: t } } return Object.assign(j, { http: r.status }) }
const get = p => rest('GET', p), post = (p, b = {}) => rest('POST', p, b), put = (p, b) => rest('PUT', p, b), del = (p, b) => rest('DELETE', p, b)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
const read = p => { try { return fs.readFileSync(path.join(h.dir, p), 'utf8') } catch { return '' } }
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`)
await c.event('gateway.ready'); await c.call('client.capabilities', { server_requests: true })
const call = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }

// A call for another profile stays in that profile
await put('/api/env?profile=work', { key: 'EXA_API_KEY', value: 'exa-work-key-123456' })
ok('profile: key goes to its own home', read('profiles/work/.env').includes('exa-work') && !read('.env').includes('exa-work'))
ok('profile: unknown one is refused', (await get('/api/config?profile=nope')).http === 404)
ok('profile: list', (await get('/api/profiles')).profiles?.length === 2)

// A session, and a prompt over the size of the replay buffer
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' }), sid = a.session_id
await c.call('prompt.submit', { session_id: sid, text: 'x'.repeat(4_500_000) })
ok('a 4 MB prompt is answered', (await c.turn(sid))?.payload.status === 'complete')
ok('the server is still there', (await get('/api/status')).http === 200)

// Slow calls in bursts: each gets its answer, also when a helper takes one while the next comes in
const lost = []; let slowest = 0
for (let i = 0; i < (WIN ? 200 : 60) && !lost.length; i++) await Promise.all(Array.from({ length: 5 }, async (_, k) => {
  const t0 = Date.now(), r = await Promise.race([c.call('rest.call', { method: 'GET', path: '/api/curator' }).then(() => '', e => `${e.code} ${e.message}`), sleep(30000).then(() => 'no answer in 30 s')])
  slowest = Math.max(slowest, Date.now() - t0); if (r) lost.push(`${i}.${k}: ${r}`)
}))
ok('bursts: no answer is lost', !lost.length, lost); if (slowest > 2000) console.log(`slowest answer of the bursts: ${slowest} ms`)

// Models
const mo = await call('model.options')
ok('models: both endpoints', mo.providers?.some(p => p.slug === 'box' && p.models.includes('mock-b')) && mo.model === 'mock-a', mo)
await call('config.set', { session_id: sid, key: 'model', value: 'mock-b --provider box' })
let from = c.events.length, n = seen.length
await c.call('prompt.submit', { session_id: sid, text: 'on the other endpoint' }); await c.turn(sid, from)
// The title of the first prompt may still be written by the old model.
const moved = seen.slice(n).filter(x => x.body.model === 'mock-b')
ok('models: a session moves to another provider with its key', moved.length && moved.every(x => x.auth === 'Bearer box-secret-key-1'), moved.map(x => x.auth))
ok('models: an auxiliary job', (await post('/api/model/set', { scope: 'auxiliary', task: 'vision', provider: 'box', model: 'mock-b' })).ok && (await get('/api/model/auxiliary')).tasks.find(t => t.task === 'vision').model === 'mock-b')
const ep = await post('/api/providers/custom-endpoints', { name: 'My Lab', base_url: `http://127.0.0.1:${MP}/v1`, model: 'mock-a', api_key: 'lab-secret-key-9' })
ok('endpoints: saved, key only in .env', ep.id === 'my-lab' && read('.env').includes('MY_LAB_API_KEY=') && !read('config.yaml').includes('lab-secret') && !JSON.stringify(ep).includes('lab-secret-key-9'), ep)
n = seen.length
ok('endpoints: models are listed', (await post('/api/providers/custom-endpoints/validate', { base_url: `http://127.0.0.1:${MP}/v1`, name: 'x', model: '' })).models?.length === 2)
await post('/api/providers/custom-endpoints', { id: 'my-lab', name: 'My Lab', base_url: 'http://127.0.0.1:9/v1', model: 'mock-a' })
ok('endpoints: a key does not follow to another server', !read('.env').includes('lab-secret'))
ok('endpoints: activate and delete', (await post('/api/providers/custom-endpoints/box/activate')).ok && (await get('/api/model/info')).provider === 'box' && (await del('/api/providers/custom-endpoints/my-lab')).ok && !read('config.yaml').includes('my-lab'))
ok('keys: pool', (await post('/api/credentials/pool', { provider: 'openrouter', api_key: 'sk-or-test-000001', label: 'one' })).count === 1 && !JSON.stringify(await get('/api/credentials/pool')).includes('sk-or-test-000001') && (await del('/api/credentials/pool/openrouter/1')).count === 0)

// Scheduled jobs run without the gateway
const job = await post('/api/cron/jobs', { name: 'soon', prompt: 'say it ' + plan({ final: 'cron says hi' }), schedule: 'every 60m', deliver: 'local' })
ok('cron: created', job.id, job)
await post(`/api/cron/jobs/${job.id}/trigger`)
ok('cron: the server runs it', await until(async () => (await get(`/api/cron/jobs/${job.id}`)).last_status === 'ok', 20000), await get(`/api/cron/jobs/${job.id}`))

// Skills, toolsets, MCP, plugins
ok('skills: create', (await post('/api/skills', { name: 'tea', content: '---\nname: tea\ndescription: How to make tea\n---\nBoil water.\n' })).http === 200 && read('skills/tea/SKILL.md').includes('Boil'))
await put('/api/skills/toggle', { name: 'tea', enabled: false })
ok('skills: switched off', (await get('/api/skills')).find?.(k => k.name === 'tea')?.enabled === false || /tea/.test(read('config.yaml')))
const sets = await get('/api/tools/toolsets')
ok('toolsets: list and switch', sets.length > 5 && (await put('/api/tools/toolsets/web', { enabled: false })).http === 200 && (await get('/api/tools/toolsets')).find(t => t.name === 'web').enabled === false)
ok('mcp: add and list', (await post('/api/mcp/servers', { name: 'echo', command: 'true' })).http === 200 && (await get('/api/mcp/servers')).servers.some(x => x.name === 'echo'))
ok('plugins: list', Array.isArray((await call('plugins.list')).plugins))

// Chat platforms
ok('messaging: a token is stored and shown masked', (await put('/api/messaging/platforms/telegram', { enabled: true, env: { TELEGRAM_BOT_TOKEN: '123456:abcdefghijklmnop' } })).http === 200 && read('.env').includes('TELEGRAM_BOT_TOKEN') && !JSON.stringify(await get('/api/messaging/platforms')).includes('abcdefghijklmnop'))
ok('webhooks: create', (await post('/api/webhooks/enable')).enabled && (await post('/api/webhooks', { name: 'ci', prompt: 'look at {event}' })).http === 200 && (await get('/api/webhooks')).subscriptions?.length === 1, await get('/api/webhooks'))
ok('pairing: list', Array.isArray((await get('/api/pairing')).pending))

// Goal, loop and heartbeat of a session
await call('slash.exec', { session_id: sid, command: '/goal tidy the folder' })
let ctl = await call('session.control.read', { session_id: sid })
ok('goal: shown', ctl.control?.goal?.title === 'tidy the folder' && ctl.control.revision.length === 64, ctl)
await call('session.control', { session_id: sid, action: 'subgoal.add', args: { text: 'no temp files' } })
ctl = await call('session.control', { session_id: sid, action: 'goal.pause' })
ok('goal: changed and paused', ctl.control?.goal.status === 'paused' && ctl.control.goal.subgoals[0] === 'no temp files' && await c.event('session.control.update', sid), ctl)
await call('session.control', { session_id: sid, action: 'goal.clear' })
ok('goal: gates cannot be added here', (await call('session.control', { session_id: sid, action: 'goal.gate.add', args: { text: 'id' } })).code === 4004)
await until(async () => !(await call('session.status', { session_id: sid })).running)

// Snapshots
const b = await c.call('session.create', { cwd: h.work, source: 'desktop' })
const turn = async (text, id = b.session_id) => { const at = c.events.length; await c.call('prompt.submit', { session_id: id, text }); return c.turn(id, at) }
fs.writeFileSync(path.join(h.work, 'keep.txt'), 'before\n')
await turn('change it ' + plan({ steps: [[['read_file', { path: 'keep.txt' }]], [['write_file', { path: 'keep.txt', content: 'after\n' }]]], final: 'done' }))
const snaps = await call('rollback.list', { session_id: b.session_id })
ok('snapshots: list', snaps.enabled && snaps.checkpoints.length > 0, snaps)
ok('snapshots: diff', /after/.test((await call('rollback.diff', { session_id: b.session_id, hash: snaps.checkpoints?.[0]?.hash })).diff))
const back = await call('rollback.restore', { session_id: b.session_id, hash: snaps.checkpoints?.[0]?.hash })
ok('snapshots: restore', back.success && fs.readFileSync(path.join(h.work, 'keep.txt'), 'utf8') === 'before\n', back)

// Side questions
const bg = await call('prompt.background', { session_id: b.session_id, text: 'quietly ' + plan({ final: 'found it' }) })
ok('background: answer comes back to the session', (await c.event('background.complete', b.session_id))?.payload.text === 'found it', bg)
const btw = await call('prompt.btw', { session_id: b.session_id, text: 'by the way ' + plan({ final: 'yes' }) })
ok('btw: answer', btw.task_id && (await c.event('btw.complete', b.session_id))?.payload.task_id === btw.task_id)
ok('context split', (await call('session.context_breakdown', { session_id: b.session_id })).categories?.some(x => x.id === 'tool_definitions' && x.tokens > 0))
{ const at = c.events.length
await turn(plan({ steps: [[['delegate_task', { tasks: [{ goal: 'count the leaves' }] }]]], final: 'started' }))
const ev = k => c.events.slice(at).find(e => e.type === k)?.payload
ok('subagents: start and end are told', await until(() => ev('subagent.complete'), 12000) && ev('subagent.start')?.goal === 'count the leaves' && ev('subagent.complete').status === 'completed', [ev('subagent.start'), ev('subagent.complete')]) }
ok('subagents: pause', (await call('delegation.pause', { paused: true })).paused && (await call('delegation.status')).paused && !(await call('delegation.pause', { paused: false })).paused)
ok('slash: a shared command', /Model|mock/.test((await call('slash.exec', { session_id: b.session_id, command: '/status' })).output))
ok('command line', /bhermes|Hermes/i.test((await call('cli.exec', { argv: ['version'] })).output) && (await call('cli.exec', { argv: ['setup'] })).blocked)

// Vault: the secret never comes back
const v = await call('vault.add', { kind: 'login', label: 'Shop', origin: 'https://shop.example', secret: { identifier: 'me@x.org', password: 'hunter2hunter2' } })
const items = await call('vault.list')
ok('vault: add, list without secrets, remove', items.items?.[0]?.identifier === 'me@x.org' && !JSON.stringify(items).includes('hunter2') && (await call('vault.remove', { id: v.id })).removed, items)

// Memory that waits for approval
await call('config.set', { key: 'memory.write_approval', value: 'true' })
await rest('PUT', '/api/config', { config: { memory: { write_approval: true } } })
const later = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id
await turn('remember ' + plan({ steps: [[['memory', { target: 'memory', operations: [{ action: 'add', content: 'likes green tea' }] }]]], final: 'noted' }), later)
const wait = await get('/api/memory/pending')
ok('memory: a write waits', wait.write_approval && wait.items?.[0]?.operations[0].after === 'likes green tea' && !read('memories/MEMORY.md').includes('green'), wait)
const yes = await post(`/api/memory/pending/${wait.items?.[0]?.id}/approve`)
ok('memory: approved', yes.applied === 1 && yes.remaining === 0 && read('memories/MEMORY.md').includes('green tea'), yes)
ok('memory: reset', (await post('/api/memory/reset', { target: 'memory' })).deleted?.[0] === 'MEMORY.md' && !read('memories/MEMORY.md'))

// Git
const repo = plain(path.join(h.dir, 'repo')), git = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@x.org', ...a], { encoding: 'utf8' })
fs.mkdirSync(repo); git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@x.org')
fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n'); git('add', '-A'); git('commit', '-qm', 'first')
fs.writeFileSync(path.join(repo, 'a.txt'), 'two\n'); fs.writeFileSync(path.join(repo, 'n.txt'), 'new\n')
const gs = await get('/api/git/status?path=' + repo)
ok('git: status', gs.branch === 'main' && gs.changed === 2 && gs.untracked === 1 && gs.added === 2, gs)
ok('git: diff', /\+two/.test((await get(`/api/git/review/diff?path=${repo}&file=a.txt&scope=uncommitted`)).diff) && /\+new/.test((await get(`/api/git/file-diff?path=${repo}&file=n.txt`)).diff))
ok('git: a file outside is refused', (await get(`/api/git/file-diff?path=${repo}&file=../config.yaml`)).http === 403)
await post('/api/git/review/stage', { path: repo, file: 'a.txt' })
ok('git: commit takes what is staged', (await post('/api/git/review/commit', { path: repo, message: 'second' })).ok && git('log', '--format=%s').startsWith('second\n') && git('status', '--porcelain') === '?? n.txt\n')
ok('git: revert', (await post('/api/git/review/revert', { path: repo, file: 'n.txt' })).ok && !fs.existsSync(path.join(repo, 'n.txt')))
const tree = await post('/api/git/worktree/add', { path: repo, name: 'try it', branch: 'try' })
ok('git: worktree', tree.branch === 'try' && fs.existsSync(path.join(tree.path ?? '', 'a.txt')) && (await get('/api/git/worktrees?path=' + repo)).worktrees.length === 2 && (await post('/api/git/worktree/remove', { path: repo, worktreePath: tree.path })).removed, tree)

// Projects
const pj = (await call('projects.create', { name: 'Tea Shop', folders: [h.work] })).project
ok('projects: made, and sessions are in it', pj?.slug === 'tea-shop' && (await c.event('projects.changed', '')) && (await call('projects.tree')).projects?.find(x => x.id === pj.id)?.sessionCount > 0, pj)
ok('projects: archive', (await call('projects.archive', { id: pj.id })).projects?.[0].archived === true && (await call('projects.for_cwd', { cwd: h.work })).project === null)

// The task board
const kb = '/api/plugins/kanban', kws = new WebSocket(`ws://127.0.0.1:${line[1]}${kb}/events?token=${TOKEN}`), news = []
kws.onmessage = e => news.push(...JSON.parse(e.data).events); await new Promise(r => { kws.onopen = r })
const t1 = (await post(kb + '/tasks', { title: '--boil water', body: 'hot', priority: 2 })).task, t2 = (await post(kb + '/tasks', { title: 'pour', parents: [t1?.id] })).task
ok('kanban: cards, one waits for the other', t1?.status === 'ready' && t1.title === '--boil water' && t2?.status === 'todo' && (await rest('PATCH', `${kb}/tasks/${t2.id}`, { status: 'ready' })).http === 409, [t1, t2])
await post(`${kb}/tasks/${t1.id}/comments`, { body: 'mind the lid' })
ok('kanban: done sets the next one free', (await rest('PATCH', `${kb}/tasks/${t1.id}`, { status: 'done', summary: 'boiled' })).task?.latest_summary === 'boiled' && (await get(`${kb}/tasks/${t2.id}`)).task.status === 'ready' && (await get(`${kb}/tasks/${t1.id}`)).comments[0].body === 'mind the lid')
const bo = await get(kb + '/board?cards=compact')
ok('kanban: the board', bo.columns?.find(x => x.name === 'done').tasks[0].id === t1.id && bo.columns.find(x => x.name === 'ready').tasks[0].link_counts.parents === 1, bo)
ok('kanban: events arrive', await until(() => news.some(e => e.kind === 'completed' && e.task_id === t1.id)), news); kws.close()
let nw = await get(`${kb}/news`); ok('kanban: news start from now', nw.events.length === 0 && /^default:\d+/.test(nw.cursor), nw)
nw = await get(`${kb}/news?since=default:0`); ok('kanban: what ended is told', nw.events.length === 1 && nw.events[0].kind === 'completed' && nw.events[0].title === '--boil water' && nw.events[0].text === 'boiled' && (await get(`${kb}/news?since=${encodeURIComponent(nw.cursor)}`)).events.length === 0, nw)
const bad = new WebSocket(`ws://127.0.0.1:${line[1]}${kb}/events?token=wrong`)
ok('kanban: events need the token', (await new Promise(r => { bad.onclose = r })).code === 4401)
const bulk = await post(kb + '/tasks/bulk', { ids: [t2.id, 't_nope'], priority: 5 })
ok('kanban: bulk', bulk.results?.[0].ok === true && bulk.results[1].ok === false && (await get(`${kb}/tasks/${t2.id}`)).task.priority === 5, bulk)
const form = new FormData(); form.append('file', new Blob(['leaf']), 'leaf.txt')
const up = await (await fetch(`${base}${kb}/tasks/${t2.id}/attachments`, { method: 'POST', headers: { 'x-hermes-session-token': TOKEN }, body: form })).json()
ok('kanban: a file', (await get(`${kb}/attachments/${up.attachment?.id}`)).text === 'leaf', up)
const nb = await post(kb + '/boards', { slug: 'shop', name: 'Shop', default_workdir: h.work })
ok('kanban: boards', nb.board?.default_workspace_kind === 'dir' && (await get(kb + '/boards')).boards.length === 2 && (await del(kb + '/boards/shop')).result?.action === 'archived' && (await get(kb + '/board?board=shop')).http === 404, nb)
ok('kanban: settings', (await put(kb + '/orchestration', { default_assignee: 'work', auto_decompose: false })).resolved_default_assignee === 'work' && (await put(kb + '/orchestration', { default_assignee: 'nope' })).http === 400)
ok('kanban: gone', (await del(`${kb}/tasks/${t1.id}`)).deleted && (await get(`${kb}/tasks/${t1.id}`)).http === 404)

// Operations
ok('hooks: add and remove', (await post('/api/ops/hooks', { event: 'on_session_end', command: 'true', approve: true })).approved && (await get('/api/ops/hooks')).hooks[0].allowed && (await del('/api/ops/hooks', { event: 'on_session_end', command: 'true' })).ok && (await get('/api/ops/hooks')).hooks.length === 0)
const bk = await post('/api/ops/backup')
const bs = await until(async () => { const x = await get('/api/actions/backup/status'); return x.running === false && x }, 20000)
ok('backup: a file is there', bs?.exit_code === 0 && fs.existsSync(bk.archive), [bk, bs])
ok('actions: unknown one', (await get('/api/actions/nope/status')).http === 404)
ok('curator: pause', (await put('/api/curator/paused', { paused: true })).paused && (await get('/api/curator')).paused)
ok('terminal backends', (await get('/api/tools/terminal/backends')).active === 'local' && (await put('/api/tools/terminal/backend', { backend: 'nope' })).http === 400)
const ts = '/api/tools/toolsets/'
const webc = await get(ts + 'web/config')
ok('tool services: listed', webc.providers?.some(p => p.web_backend === 'tavily' && p.status === 'needs_keys') && (await get(ts + 'nope/config')).http === 400, webc)
const sk = await put(ts + 'web/env', { env: { TAVILY_API_KEY: 'tk-1' } }), blank = await put(ts + 'web/env', { env: { TAVILY_API_KEY: '' } })
ok('tool services: a key, and an empty field keeps it', sk.saved?.[0] === 'TAVILY_API_KEY' && blank.is_set?.TAVILY_API_KEY === true && blank.skipped.length === 1, [sk, blank])
ok('tool services: no other variable', (await put(ts + 'web/env', { env: { HERMES_DASHBOARD_SESSION_TOKEN: 'x' } })).http === 400)
ok('tool services: choose', (await put(ts + 'web/provider', { provider: 'Exa', capability: 'extract' })).ok && (await get(ts + 'web/config')).active_extract_backend === 'exa' && (await put(ts + 'web/provider', { provider: 'xAI Web Search (Grok)', capability: 'extract' })).http === 400)
ok('tool services: a model', (await put(ts + 'image_gen/model', { model: 'fal-ai/flux-2-pro' })).ok && (await get(ts + 'image_gen/models')).current === 'fal-ai/flux-2-pro' && (await put(ts + 'image_gen/model', { model: 'nope' })).http === 400)
ok('memory service: its key', (await put('/api/memory/providers/mem0/config', { values: { api_key: 'm-1' } })).ok && (await get('/api/memory/providers/mem0/config')).fields[0].is_set)
ok('files: a folder', (await post('/api/files/mkdir', { path: h.work + '/x/y' })).ok && fs.statSync(h.work + '/x/y').isDirectory() && (await post('/api/files/mkdir', { path: h.dir + '/.env' })).http >= 400)
ok('voice: relay', (await get('/api/audio/voice-config')).stt?.mode === 'relay' && (await post('/api/audio/transcribe', { data_url: 'nope' })).http === 400)

c.ws.close(); s.kill(); await s.gone; fs.rmSync(h.dir, { recursive: true, force: true }); done()
