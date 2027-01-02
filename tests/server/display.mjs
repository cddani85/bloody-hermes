// The bot's screen: started, watched, taken over, handed back and stopped, with stand-ins for the X server
// and Xfce. The launcher script, the lease and the way of the pictures are the real ones. Linux only.
import { model, home, start, until, socket, ok, done, sleep, PORT } from './lib.mjs'
import { fakes } from './screen_fake.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
if (process.platform !== 'linux') { console.log('skipped: the screen is a Linux host\'s'); process.exit(0) }
const MP = PORT + 3, TOKEN = 'test-token-0123456789', m = await model(MP), h = home('display', MP, 'tools:\n  tool_search: off\n')
const bin = path.join(h.dir, 'bin'), bd = path.join(h.dir, 'bot-desktop')
const env = { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, PATH: bin + ':' + process.env.PATH, DISPLAY: '', WAYLAND_DISPLAY: '', XDG_RUNTIME_DIR: h.dir }
const run = args => { try { return execFileSync(process.env.BH || path.resolve('bhermes'), args, { env: { ...process.env, ...env, BHERMES_HOME: h.dir }, encoding: 'utf8' }) } catch (e) { return String(e.stdout) + e.stderr } }
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], env)
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const url = `ws://127.0.0.1:${line[1]}`, c = await socket(`${url}/api/ws?token=${TOKEN}`), d = await socket(`${url}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); await d.event('gateway.ready')
const ask = k => async (n, p = {}) => { try { return await k.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }, call = ask(c), other = ask(d)
const log = () => { try { return fs.readFileSync(path.join(bd, 'fake.log'), 'utf8') } catch { return '' } }

// Without the packages it says what is missing; nothing is started or shared by asking
let st = await call('display.status'); ok('what is missing is named', st.supported && !st.running && st.missing.includes('Xvnc'), st)
ok('and it does not start', !!(await call('display.start')).error); ok('nothing to watch', !!(await call('display.observe')).error)
fakes(bin); st = await call('display.status'); ok('all there, still off', st.supported && !st.running && !st.missing.length, st)
st = await call('display.start'); ok('it starts', st.running === true, st); if (!st.running) { console.log(fs.readFileSync(path.join(bd, 'launcher.log'), 'utf8')); s.kill(); process.exit(1) }
ok('the window is told', c.events.some(e => e.type === 'display.status' && e.payload.running)); ok('a second start finds it', (await call('display.start')).running)
ok('only its owner can reach it', (fs.statSync(path.join(bd, 'rfb.sock')).mode & 0o77) === 0 && (fs.statSync(bd).mode & 0o77) === 0)

const v = await call('display.observe'); let n = 0, pic = '', f
const frame = async () => { f = await call('display.frame', { viewer_id: v.viewer_id, after: n }); if (f.n) n = f.n; if (f.data) pic = f.data; return f }
const wait = async g => { const end = Date.now() + 8000; do { await frame(); if (await g(f)) return true } while (Date.now() < end); return false }
ok('a picture comes', await wait(() => pic) && Buffer.from(pic, 'base64')[0] === 0xff && f.w === 1440 && f.h === 900 && !f.mine && f.lease.holder === 'agent', { ...f, data: 0 })
ok('the small picture', /^data:image\/jpeg/.test((await call('display.thumbnail')).data_url))
const press = [{ t: 'down', x: 40, y: 50 }, { t: 'up', x: 40, y: 50 }, { t: 'text', s: 'Hé' }, { t: 'key', k: 'Enter' }, { t: 'keyup', k: 'Enter' }]
ok('a watcher types nothing', (await call('display.input', { viewer_id: v.viewer_id, events: press })).ok === false && !/mouse|key/.test(log()))
ok('another connection cannot use this view', !!(await other('display.frame', { viewer_id: v.viewer_id })).error && !!(await other('display.lease.acquire', { viewer_id: v.viewer_id })).error)

let l = await call('display.lease.acquire', { viewer_id: v.viewer_id }); ok('taken over', l.lease?.holder === 'human', l)
ok('everyone is told', !!(await until(() => d.events.find(e => e.type === 'display.lease' && e.payload.lease.holder === 'human')))); ok('the name of the viewer stays here', !JSON.stringify(d.events).includes(v.viewer_id))
const was = n; await call('display.input', { viewer_id: v.viewer_id, events: press }); ok('hands arrive', !!await until(() => /mouse 1 40 50/.test(log()) && /key 1 72\n/.test(log()) && /key 1 233\n/.test(log()) && /key 1 65293/.test(log())), log())
ok('and the picture changes', await wait(() => n > was && f.mine))
ok('no small picture while a person types', (await call('display.thumbnail')).suppressed === 'human_has_control')
// The agent is kept away from the screen meanwhile
fs.appendFileSync(h.config || path.join(h.dir, 'config.yaml'), 'computer_use:\n  enabled: true\n')
const sid = (await call('session.create', { cwd: h.work, source: 'desktop' })).session_id, from = c.events.length
await c.call('prompt.submit', { session_id: sid, text: `{{${JSON.stringify({ steps: [[['computer_use', { action: 'capture' }]]], final: 'done' }).slice(1, -1)}}}` }); await c.turn(sid, from)
const r = c.events.slice(from).find(e => e.type === 'tool.complete')?.payload.result; ok('the agent is refused', r?.code === 'human_has_control', r)
const w = await other('display.observe'); l = await other('display.lease.acquire', { viewer_id: w.viewer_id }); ok('a second person takes it from the first', l.lease?.holder === 'human' && await wait(x => x.mine === false), l)
ok('the first types nothing now', (await call('display.input', { viewer_id: v.viewer_id, events: press })).ok === false); ok('nor hands back what is not theirs', (await call('display.lease.release', { viewer_id: v.viewer_id })).lease?.holder === 'human')
ok('a held screen is not stopped', !!(await call('display.stop')).error); ok('the command line says who has it', /human/i.test(run(['screen', 'status'])), run(['screen', 'status']))
await other('display.leave', { viewer_id: w.viewer_id }); ok('who leaves gives it back', !!await until(async () => (await call('display.status')).lease?.holder === 'agent'))

// The original's own way: an RFB stream over a socket with a ticket for one use
const t = await call('display.observe'), raw = q => new Promise(go => { const x = new WebSocket(`${url}/api/display/ws?${q}`); x.binaryType = 'arraybuffer'; let got = ''; x.onmessage = e => { got += Buffer.from(e.data).toString('latin1'); if (got.startsWith('RFB 003.008')) { x.close(); go('rfb') } }; x.onclose = e => go(e.code); x.onerror = () => {} })
ok('the stream', await raw(`display_ticket=${t.ticket}`) === 'rfb'); const again = await raw(`display_ticket=${t.ticket}`); ok('a ticket is good once', again !== 'rfb', again)
st = await call('display.stop'); ok('it stops', st.stopped && !st.running, st); ok('the view ends', await wait(x => x.over) && f.running === false, f)
await sleep(300); const pid = (() => { try { return fs.readFileSync(path.join(bd, 'launcher.pid'), 'utf8').split(' ')[0] } catch { return '' } })(); ok('nothing of it is left', !pid || !fs.existsSync(`/proc/${pid}`))
// Installing: the password is asked of the window that pressed the button, and goes to sudo alone. Here
// sudo, the package manager and "not root" are stand-ins.
fs.writeFileSync(path.join(bin, 'sudo'), '#!/bin/sh\n[ "$1" = -n ] && exit 1\nread -r w; echo "$w" > "' + h.dir + '/sudo.word"; shift 3; exec "$@"\n', { mode: 0o755 })
fs.writeFileSync(path.join(bin, 'apt-get'), '#!/bin/sh\necho "Setting up $# packages"\n', { mode: 0o755 })
const YES = { confirm: true }, bare = await call('display.install'); ok('nothing is installed without the word', bare.code === 4004 && !c.events.some(e => e.type === 'display.install.log'), bare)
if (process.getuid() !== 0) {
  for (const [word, code] of [['', -1], ['pw-77 x', 0]]) {
    const n = c.asks.length, go = call('display.install', YES), q = await until(() => c.asks.slice(n).find(x => x.method === 'display.install.sudo')); ok('the password is asked', !!q)
    c.ws.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { password: word } })); const g = await go; ok('an install with and without it', g.code === code, g)
  }
  ok('sudo has it', fs.readFileSync(path.join(h.dir, 'sudo.word'), 'utf8') === 'pw-77 x\n')
  ok('nobody else', !d.asks.some(x => x.method === 'display.install.sudo') && !JSON.stringify([c.events, d.events]).includes('pw-77') && !s.err.includes('pw-77'))
} else { const g = await call('display.install', YES); ok('the package manager runs', g.code === 0 && c.events.some(e => e.type === 'display.install.log' && /Setting up \d+ packages/.test(e.payload.line)), g); ok('and the window is told the end', c.events.some(e => e.type === 'display.install.done' && e.payload.code === 0)) }
// A server that ends in the middle does not cut the package manager off
if (process.getuid() === 0) {
  fs.writeFileSync(path.join(bin, 'apt-get'), `#!/bin/sh\necho begun\nsleep 2\necho more words\necho end > ${h.dir}/whole\n`, { mode: 0o755 }); call('display.install', YES)
  await until(() => c.events.some(e => e.type === 'display.install.log' && e.payload.line === 'begun')); s.kill(); await s.gone; ok('the install was not over', !fs.existsSync(h.dir + '/whole')); await sleep(3000); ok('and goes on to its end', fs.existsSync(h.dir + '/whole'))
}
s.kill(); await s.gone; fs.rmSync(h.dir, { recursive: true, force: true }); done()
