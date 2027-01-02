// Scanned PDFs (a stand-in for Firecrawl), achievements, and services with stand-ins for systemctl,
// launchctl, schtasks and wscript that really start what they are told to. PORT is the first of six.
import http from 'node:http'; import fs from 'node:fs'
import { PORT, BIN, WIN, model, home, start, ok, done, seen, until, sleep } from './lib.mjs'
if (WIN) { console.log('skipped: this needs scripts as programs'); process.exit(0) }
await model(PORT)
const run = async (h, args, env) => { const p = start(h, args, env); await p.gone; return p }
const turn = async (h, steps, env) => { const n = seen.length, p = await run(h, ['-z', `{{"steps":${JSON.stringify(steps)},"final":"done"}}`], env); return seen.slice(n).at(-1).body.messages.filter(m => m.role === 'tool').map(m => m.content).concat(p.err) }

// ---- a scan ----
const asked = []; let answer = { success: true, data: { markdown: '# Invoice 4711\n\nTotal: 12.50' } }, status = 200
http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => { asked.push({ url: q.url, auth: q.headers.authorization, body: Buffer.concat(b).toString('latin1') }); r.writeHead(status, { 'content-type': 'application/json' }); r.end(JSON.stringify(answer)) }) }).listen(PORT + 1, '127.0.0.1')
const pdf = mark => { // one page that is only a picture
  const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>', `<</Length 30>>\nstream\nq 200 0 0 200 0 0 cm /I Do Q  \nendstream`, '<</Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8/Length 1>>\nstream\n\x80\nendstream']
  let s = `%PDF-1.4\n%${mark}\n`; const at = o.map((x, i) => { const a = s.length; s += `${i + 1} 0 obj\n${x}\nendobj\n`; return a }); const x = s.length
  s += `xref\n0 6\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`; return Buffer.from(s, 'latin1')
}
let h = home('ocr', PORT); fs.writeFileSync(h.work + '/scan.pdf', pdf('a')); fs.writeFileSync(h.work + '/other.pdf', pdf('b'))
const key = { FIRECRAWL_API_KEY: 'fc-secret-key-123456', FIRECRAWL_API_URL: `http://127.0.0.1:${PORT + 1}/` }
let out = await turn(h, [[['read_file', { path: 'scan.pdf' }]]]); ok('without a key it says what is missing', /NEEDS OCR/.test(out[0]) && !asked.length, out)
out = await turn(h, [[['read_file', { path: 'scan.pdf' }]], [['read_file', { path: 'scan.pdf' }]]], key)
ok('the scan is read', out[0].includes('Invoice 4711') && asked.length === 1 && asked[0].url === '/v2/parse' && asked[0].auth === 'Bearer fc-secret-key-123456' && asked[0].body.includes('%PDF-1.4'), [out, asked.length])
ok('its text is kept', fs.readdirSync(h.dir + '/cache/ocr').length === 1)
status = 402; answer = { error: 'no credits for fc-secret-key-123456' }
out = await turn(h, [[['read_file', { path: 'other.pdf' }]]], key); ok('a failure is told, without the key', /Hosted OCR was attempted and failed/.test(out[0]) && !out[0].includes('fc-secret-key'), out)
fs.appendFileSync(h.dir + '/config.yaml', 'file_tools:\n  hosted_ocr: false\n'); const before = asked.length
await turn(h, [[['read_file', { path: 'other.pdf' }]]], key); ok('it can be turned off', asked.length === before)

// ---- achievements ----
h = home('badges', PORT); await turn(h, [[['terminal', { command: 'echo hi' }]], [['terminal', { command: 'nosuchcommand_x' }]], [['read_file', { path: 'nothing.txt' }]]])
let p = await run(h, ['achievements', 'scan']); ok('the badges are counted', p.code === 0 && /\d+/.test(p.out), p)
p = await run(h, ['achievements', 'all']); ok('all are shown', p.out.split('\n').length > 40, p.out)

// ---- services ----
// One program under four names. It keeps what it was asked in calls.txt, and starts for real.
const FAKE = `#!${process.execPath}
const fs = require('fs'), cp = require('child_process'), path = require('path'), D = process.env.FAKE_DIR, me = path.basename(process.argv[1]), a = process.argv.slice(2)
fs.appendFileSync(D + '/calls.txt', me + ' ' + a.join(' ') + '\\n')
const bye = (code, out) => { if (out) console.log(out); process.exit(code) }
const go = (argv, env, log) => { const o = fs.openSync(log, 'a'); const p = cp.spawn(argv[0], argv.slice(1), { env, detached: true, stdio: ['ignore', o, o] }); p.unref(); return p.pid }
const alive = f => { try { const n = +fs.readFileSync(f); process.kill(n, 0); return n } catch { return 0 } }
const stop = f => { const n = alive(f); if (n) process.kill(n, 'SIGTERM'); for (let i = 0; i < 100 && alive(f); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); fs.rmSync(f, { force: true }) }
const base = { HOME: process.env.HOME, PATH: process.env.PATH, FAKE_DIR: D, BHERMES_SERVICE_MANAGER: process.env.BHERMES_SERVICE_MANAGER }
if (me === 'systemctl') {
  if (a.shift() !== '--user') bye(1, 'not a user unit')
  const [verb, ...rest] = a, name = rest.at(-1), pid = D + '/' + name + '.pid'
  const begin = () => {
    const u = fs.readFileSync(process.env.HOME + '/.config/systemd/user/' + name + '.service', 'utf8'), env = { ...base }
    for (const m of u.matchAll(/^Environment="(\\w+)=(.*)"$/gm)) env[m[1]] = m[2]
    fs.writeFileSync(pid, String(go(u.match(/^ExecStart=(.*)$/m)[1].replaceAll('"', '').split(' '), env, D + '/' + name + '.log')))
  }
  if (verb === 'start') begin(); else if (verb === 'stop') stop(pid); else if (verb === 'restart') { stop(pid); begin() } else if (verb === 'disable') stop(pid)
  else if (verb === 'show') bye(0, String(alive(pid)))
  bye(0)
}
if (me === 'launchctl') {
  const loaded = D + '/loaded', pid = D + '/agent.pid', domain = 'user/' + process.getuid()
  const begin = file => { const t = fs.readFileSync(file, 'utf8'), env = { ...base }; const argv = [...t.match(/<array>([^]*?)<\\/array>/)[1].matchAll(/<string>(.*?)<\\/string>/g)].map(m => m[1]); for (const m of t.match(/<dict>[^]*<dict>([^]*?)<\\/dict>/)[1].matchAll(/<key>(.*?)<\\/key>\\s*<string>(.*?)<\\/string>/g)) env[m[1]] = m[2]; fs.writeFileSync(pid, String(go(argv, env, t.match(/<key>StandardOutPath<\\/key>\\s*<string>(.*?)</)[1]))) }
  const file = () => fs.readFileSync(loaded, 'utf8')
  if (a[0] === 'managername') bye(0, 'Background')
  if (a[0] === 'print') { if (!a[1].startsWith(domain + '/') || !fs.existsSync(loaded)) bye(113, 'Could not find service'); bye(0, '\\tstate = running\\n\\tpid = ' + alive(pid)) }
  if (a[0] === 'bootstrap') { const n = D + '/eio'; if (fs.existsSync(n)) { fs.rmSync(n); bye(5, 'Bootstrap failed: 5: Input/output error') } fs.writeFileSync(loaded, a[2]); begin(a[2]); bye(0) }
  if (a[0] === 'bootout') { if (!fs.existsSync(loaded)) bye(3); stop(pid); fs.rmSync(loaded); bye(0) }
  if (a[0] === 'kickstart') { if (a[1] === '-k') stop(pid); if (!alive(pid)) begin(file()); bye(0) }
  bye(0)
}
if (me === 'schtasks') {
  const f = D + '/task.xml', v = a[0]
  if (v === '/Create') { if (fs.existsSync(D + '/denied')) bye(1, 'ERROR: Access is denied.'); fs.copyFileSync(a.at(-1).replaceAll('\\\\', '/'), f); bye(0) }
  if (v === '/Delete') { if (!fs.existsSync(f)) bye(1, 'ERROR: cannot find'); fs.rmSync(f); bye(0) }
  bye(fs.existsSync(f) ? 0 : 1)
}
if (me === 'wscript') { // the launcher: its variables and the one command it runs
  const raw = fs.readFileSync(a.at(-1).replaceAll('\\\\', '/')); if (raw[0] !== 0xff || raw[1] !== 0xfe) bye(1)
  const t = raw.toString('utf16le').slice(1), env = { ...base }; for (const m of t.matchAll(/^env\\.Item\\("(\\w+)"\\) = "(.*)"\\r$/gm)) env[m[1]] = m[2]
  const words = t.match(/sh\\.Run\\("(.*)", 0, True\\)/)[1].replaceAll('""', '"').match(/"[^"]*"|\\S+/g).map(w => w.replaceAll('"', '')); words[0] = words[0].replaceAll('\\\\', '/')
  const r = cp.spawnSync(words[0], words.slice(1), { env, stdio: 'ignore' }); process.exit(r.status)
}
`
const up = async (port) => { try { return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok } catch { return false } }
for (const [kind, port] of [['systemd', PORT + 2], ['launchd', PORT + 3], ['tasks', PORT + 4]]) {
  h = home('svc-' + kind, PORT, `platforms:\n  webhook:\n    enabled: true\n    extra:\n      port: ${PORT + 5}\n      secret: abcdefghijklmnop1234\n`)
  const bin = h.dir + '/bin', D = h.dir + '/fake'; fs.mkdirSync(bin); fs.mkdirSync(D)
  for (const n of ['systemctl', 'launchctl', 'schtasks', 'wscript']) fs.writeFileSync(`${bin}/${n}`, FAKE, { mode: 0o755 })
  const env = { PATH: bin + ':' + process.env.PATH, FAKE_DIR: D, BHERMES_SERVICE_MANAGER: kind, APPDATA: h.dir + '/AppData' }
  const go = (...a) => run(h, a, env), calls = () => fs.existsSync(D + '/calls.txt') ? fs.readFileSync(D + '/calls.txt', 'utf8') : ''
  p = await go('serve', 'start'); ok(`${kind}: nothing to start yet`, p.code === 1 && /no service is installed/.test(p.err), p)
  p = await go('serve', 'install', '--port', '0'); ok(`${kind}: a free port is no address`, p.code === 1, p)
  p = await go('serve', 'install', '--host', '1.2.3.4$(id)'); ok(`${kind}: the address is checked`, p.code === 1, p)
  p = await go('serve', 'install', '--port', String(port)); ok(`${kind}: serve is installed`, p.code === 0 && /Service installed/.test(p.out), p)
  const token = fs.readFileSync(h.dir + '/.env', 'utf8').match(/HERMES_DASHBOARD_SESSION_TOKEN=["']?([^\s"']+)/)?.[1]
  ok(`${kind}: with a token that stays and is not shown`, token?.length >= 16 && !p.out.includes(token) && !calls().includes(token), p.out)
  if (kind === 'launchd') fs.writeFileSync(D + '/eio', '')
  p = await go('serve', 'start'); ok(`${kind}: serve runs`, p.code === 0 && await up(port), [p, calls()])
  const q = await fetch(`http://127.0.0.1:${port}/api/sessions`, { headers: { 'x-hermes-session-token': token } }); ok(`${kind}: it takes the token`, q.status === 200, q.status)
  p = await go('serve', 'status'); ok(`${kind}: status`, p.code === 0 && /pid \d+/.test(p.out), p); const one = p.out.match(/pid (\d+)/)?.[1]
  p = await go('serve', 'restart'); const two = (await go('serve', 'status')).out.match(/pid (\d+)/)?.[1]; ok(`${kind}: restart is a new process`, p.code === 0 && two && one !== two, [p, one, two])
  if (kind === 'tasks') { process.kill(+two, 'SIGKILL'); await sleep(100); ok('tasks: one that fell is started again', await until(() => up(port)), calls()) }
  p = await go('serve', 'stop'); ok(`${kind}: serve stops`, p.code === 0 && await until(async () => !await up(port)), p); await sleep(600); ok(`${kind}: and stays so`, !await up(port))
  p = await go('serve', 'status'); ok(`${kind}: status says so`, p.code === 3, p)
  p = await go('serve', 'uninstall'); ok(`${kind}: serve is gone`, p.code === 0 && (await go('serve', 'status')).out.includes('Not installed'), p)
  // The dashboard gives a link.
  await go('dashboard', 'install', '--port', String(port)); p = await go('dashboard', 'start'); ok(`${kind}: the dashboard runs`, p.code === 0, p)
  p = await go('dashboard', 'link'); const code = p.out.match(/launch=(\S+)/)?.[1]; const l = await fetch(`http://127.0.0.1:${port}/api/auth/launch`, { method: 'POST', body: JSON.stringify({ code }) }); ok(`${kind}: its link opens it`, l.status === 200 && (await l.json()).token === token, p)
  p = await go('dashboard', 'uninstall'); ok(`${kind}: the dashboard is gone`, p.code === 0 && await until(async () => !await up(port)), p)
  // The gateway.
  if (kind === 'tasks') fs.writeFileSync(D + '/denied', '')
  p = await go('gateway', 'install'); ok(`${kind}: the gateway is installed`, p.code === 0, p)
  const entry = h.dir + '/AppData/Microsoft/Windows/Start Menu/Programs/Startup'; if (kind === 'tasks') ok('tasks: refused, so the Startup folder', /Startup folder/.test(p.out) && fs.readdirSync(entry).length === 1, p)
  p = await go('gateway', 'start'); ok(`${kind}: the gateway runs`, p.code === 0, [p, calls()])
  p = await go('gateway', 'status'); ok(`${kind}: its status`, p.code === 0 && /Service: \//.test(p.out), p); const g1 = p.out.match(/pid (\d+)/)?.[1]
  p = await go('gateway', 'restart'); const g2 = (await go('gateway', 'status')).out.match(/pid (\d+)/)?.[1]; ok(`${kind}: the gateway restarts`, p.code === 0 && g2 && g1 !== g2, [p, g1, g2])
  p = await go('gateway', 'stop'); ok(`${kind}: the gateway stops`, p.code === 0 && (await go('gateway', 'status')).code === 3, p)
  p = await go('gateway', 'uninstall'); ok(`${kind}: the gateway is gone`, p.code === 0 && /not installed/.test((await go('gateway', 'status')).out), p); if (kind === 'tasks') ok('tasks: and the Startup folder is empty', fs.readdirSync(entry).length === 0)
}
done()
