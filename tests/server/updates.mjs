// Update channels, what an update would cut off, and stopping one: with a source folder of its own and a pretended compiler.
import { model, home, until, socket, base, ok, done, PORT } from './lib.mjs'
import { BIN } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawn } from 'node:child_process'
const MP = PORT + 9, TOKEN = 'test-token-0123456789'
await model(MP)
const h = home('updates', MP), up = path.join(h.dir, 'up'), src = path.join(h.dir, 'src'), bin = path.join(h.dir, 'bin'); fs.mkdirSync(up); fs.mkdirSync(bin)
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', env: { ...base(h.dir), GIT_CONFIG_NOSYSTEM: '1' } }).trim()
let n = 0; const commit = (what, ...tags) => { fs.writeFileSync(path.join(up, 'f'), `${++n}`); git(up, 'add', '-A'); git(up, 'commit', '-qm', what); for (const t of tags) git(up, 'tag', t) }
git(up, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(up, 'package.blood'), '// x\n'); fs.writeFileSync(path.join(up, '.gitignore'), 'bhermes*\n'); commit('start')
git(h.dir, 'clone', '-q', up, src); const me = path.join(src, 'bhermes'); fs.copyFileSync(BIN, me); fs.chmodSync(me, 0o755)
fs.writeFileSync(path.join(bin, 'blood'), `#!/bin/sh\necho compiling; [ -e ${h.dir}/quick ] || sleep 30\nfor o; do :; done\ncp ${me} "$o"; echo built\n`); fs.chmodSync(path.join(bin, 'blood'), 0o755)
const s = spawn(me, ['serve', '--host', '127.0.0.1', '--port', '0'], { cwd: h.work, env: { ...base(h.dir), PATH: `${bin}:${process.env.PATH}`, BHERMES_HOME: h.dir, HERMES_DASHBOARD_SESSION_TOKEN: TOKEN } }); s.out = ''; s.stdout.on('data', d => s.out += d); s.stderr.on('data', d => s.out += d); process.on('exit', () => s.kill())
const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out); process.exit(1) }
const ask = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${l[1]}/api/${p}`, { method: m, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, ...await r.json() } }
const check = () => ask('GET', 'hermes/update/check'), pick = channel => ask('POST', 'hermes/update/channel', { channel }), head = () => git(src, 'log', '-1', '--format=%s')

let r = await check(); ok('follows the branch at first', r.channel === 'main' && r.channel_selectable && r.behind === 0, r)
r = await pick('stable'); ok('nothing released', r.status === 200 && r.channel === 'stable' && r.behind === null && !r.update_available && r.message.includes('No release'), r)
ok('only the three', (await pick('nightly')).status === 400 && (await pick('')).status === 400)
commit('one', 'v1.0.0'); commit('two', 'v1.10.0'); commit('three', 'v1.11.0-rc1', 'v1.9.0'); commit('four', '--help'.slice(2)); commit('five')
r = await check(); ok('the newest release', r.source_version === 'v1.10.0' && r.behind === 2 && r.can_apply && r.commits.map(c => c.summary).join() === 'two,one', r)
r = await pick('canary'); ok('the newest tag', r.channel === 'canary' && ['v1.11.0-rc1', 'v1.9.0'].includes(r.source_version) && r.behind === 3, r)
ok('main has all', (await pick('main')).behind === 5); await pick('stable')
ok('nothing to stop', (await ask('POST', 'hermes/update/cancel')).status === 409)
await ask('POST', 'hermes/update'); await until(async () => (await ask('GET', 'actions/hermes-update/status')).lines?.some(x => x.includes('compiling')))
ok('while it runs', (await pick('main')).status === 409 && head() === 'two')
r = await ask('POST', 'hermes/update/cancel'); ok('stopped', r.ok && r.cancelled && r.pending_exit === false, r)
r = await until(async () => { const x = await ask('GET', 'actions/hermes-update/status'); return !x.running && x }); ok('and everything is as it was', head() === 'start' && !fs.existsSync(me + '.new') && r.exit_code !== 0 && r.lines.join().includes('Stopped'), [head(), r])
fs.writeFileSync(path.join(h.dir, 'quick'), ''); await ask('POST', 'hermes/update'); r = await until(async () => { const x = await ask('GET', 'actions/hermes-update/status'); return !x.running && x }, 20000)
ok('an update goes to the release, not past it', r.exit_code === 0 && head() === 'two' && (await check()).behind === 0, [head(), r])
git(src, 'pull', '-q', '--ff-only'); r = await check(); ok('newer than the release stays', r.behind === 0 && r.ahead_of_release && r.message.includes('newer than v1.10.0'), r)

const c = await socket(`ws://127.0.0.1:${l[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); ok('nobody works', (await ask('GET', 'hermes/update/active-work')).count === 0)
const { session_id: sid } = await c.call('session.create', { cwd: h.work }); await c.call('prompt.submit', { session_id: sid, text: `water {{"final":"a b c d e f","wait":300}}` }); await c.event('message.start', sid)
r = await ask('GET', 'hermes/update/active-work'); ok('who works', r.count === 1 && r.active_work[0].kind === 'chat' && r.active_work[0].title.startsWith('water'), r)
s.kill(); done()
