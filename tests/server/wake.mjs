// The wake word over the server, with a stand-in for the program that listens (the real engines are pip
// packages; set WAKE_ENV to an environment that has pyopen-wakeword, and WAKE_WAV to somebody saying
// "hey hermes" as 16 kHz raw samples, to check those too).
import fs from 'node:fs'; import path from 'node:path'
import { ok, done, home, start, until, socket, sleep, PORT } from './lib.mjs'
const h = home('wake', PORT + 1)
const cfg = more => fs.writeFileSync(path.join(h.dir, 'config.yaml'), `model:\n  default: m\n  base_url: http://127.0.0.1:1/v1\n${more}`)
const SPEECH = 'stt:\n  provider: openai\n  openai:\n    api_key: k\ntts:\n  provider: openai\n  openai:\n    api_key: k\n'
const env = path.join(h.dir, 'cache/wakewords/env'), bin = path.join(env, 'bin'); fs.mkdirSync(bin, { recursive: true })
const stub = path.join(h.dir, 'stub.mjs'), log = path.join(h.dir, 'stub.log')
fs.writeFileSync(stub, `import fs from 'node:fs'
const o = JSON.parse(process.argv.at(-1)); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ o, key: process.env.PORCUPINE_ACCESS_KEY, env: Object.keys(process.env), args: process.argv.slice(2, 4) }) + '\\n')
const say = v => process.stdout.write(JSON.stringify(v) + '\\n')
if (o.sensitivity === 0.1) { say({ event: 'error', kind: 'misconfigured', why: 'no such model' }); process.exit() }
if (o.sensitivity === 0.2) { say({ event: 'error', kind: 'unheard', why: 'x', unheard: [{ phrase: 'q', profile: 'default', reason: 'cannot_spell' }] }); process.exit() }
say({ event: 'ready', frame_length: 1280, unheard: [] })
let b = Buffer.alloc(0), loud = 0
process.stdin.on('end', () => process.exit()); process.stdin.on('data', d => { b = Buffer.concat([b, d]); while (b.length >= 4) { const n = b.readUInt32LE(0); if (b.length < n + 4) return; const x = b.subarray(4, 4 + n); b = b.subarray(4 + n); if (!n) { loud = 0; continue } for (let i = 0; i + 1 < n; i += 2) if (Math.abs(x.readInt16LE(i)) > 5000) loud++; if (loud > 3000) { loud = 0; say({ event: 'wake', phrase: 'hey hermes', profile: '' }) } } })
`)
fs.writeFileSync(path.join(bin, 'python3'), `#!/bin/sh\nexec ${process.execPath} ${stub} "$@"\n`, { mode: 0o755 })
fs.writeFileSync(path.join(env, 'openwakeword.txt'), 'pyopen-wakeword==1.1.0'); fs.writeFileSync(path.join(env, 'porcupine.txt'), 'pvporcupine==4.0.3')
// A microphone: an arecord that gives silence, and loud sound while the file LOUD is there.
const tools = path.join(h.dir, 'tools'); fs.mkdirSync(tools); const LOUD = path.join(h.dir, 'LOUD'), OPEN = path.join(h.dir, 'OPEN')
fs.writeFileSync(path.join(tools, 'arecord'), `#!${process.execPath}\nconst fs = require('fs'); if (process.argv.includes('-L') || process.argv.includes('-l')) { console.log('sysdefault:CARD=PCH\\n    Built-in'); process.exit() }
fs.writeFileSync(${JSON.stringify(OPEN)}, String(process.pid))
setInterval(() => { const b = Buffer.alloc(1280); if (fs.existsSync(${JSON.stringify(LOUD)})) for (let i = 0; i < 640; i++) b.writeInt16LE(i % 2 ? 9000 : -9000, i * 2); process.stdout.write(b) }, 40)
`, { mode: 0o755 })
cfg(SPEECH)
const p = start(h, ['serve', '--host', '127.0.0.1', '--port', String(PORT)], { HERMES_DASHBOARD_SESSION_TOKEN: 'T', PATH: tools + ':' + process.env.PATH })
process.on('exit', () => p.kill())
ok('server is up', await until(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok } catch { } }), p.err + p.out)
const open = () => { try { return process.kill(+fs.readFileSync(OPEN, 'utf8'), 0) } catch { return false } }
const join = () => socket(`ws://127.0.0.1:${PORT}/api/ws?token=T`)
const c = await join(), yaml = () => fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8')
const loud = Buffer.alloc(2560); for (let i = 0; i < 1280; i++) loud.writeInt16LE(i % 2 ? 9000 : -9000, i * 2)
const wakes = (x, from = 0) => x.events.slice(from).filter(e => e.type === 'wake.detected')

let r = await c.call('wake.status', { surface: 'gui' })
ok('it is off by itself', !r.listening && !r.enabled && r.available && r.provider === 'openwakeword' && r.capture === 'local' && r.phrase === 'hey hermes', r)
r = await c.call('wake.start', { surface: 'gui' }); ok('it does not start unasked', r.started === false && r.reason === 'disabled' && !fs.existsSync(log), r)
r = await c.call('wake.start', { surface: 'gui', persist: true, session_id: 'sid1' })
ok('it starts when asked', r.started && r.enabled_persisted && r.capture === 'local' && r.frame_length === 1280 && r.sample_rate === 16000 && /enabled: true/.test(yaml()), r)
let told = JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').at(-1))
ok('the program gets its settings and no keys', told.o.sensitivity === 0.6 && told.o.confirm === 3 && told.args[0] === '-I' && fs.statSync(told.o.model).size === 206764 && !told.env.some(k => /KEY|TOKEN/.test(k)), told)
r = await c.call('wake.status'); ok('it listens', r.listening && r.owned_by_caller && r.owner_surface === 'gui' && r.enabled, r)
const d = await join(); r = await d.call('wake.start', { surface: 'tui' }); ok('only one listens', r.started === false && r.reason === 'owned' && r.owner_surface === 'gui', r)
r = await d.call('wake.pause'); ok('another client cannot pause it', r.paused === false && r.reason === 'not_owner', r)
fs.writeFileSync(LOUD, '')
ok('the phrase is heard', await until(() => wakes(c).length === 1) && wakes(c)[0].session_id === 'sid1' && wakes(c)[0].payload.start_new_session === true && wakes(c)[0].payload.profile === null && wakes(c)[0].payload.phrase === 'hey hermes', c.events)
ok('only its owner is told', wakes(d).length === 0)
ok('then the microphone is free', await until(() => !open())); fs.unlinkSync(LOUD)
r = await c.call('wake.status'); ok('it rests', !r.listening && r.owned_by_caller, r)
r = await c.call('wake.resume'); ok('it goes on when told', r.resumed && await until(() => open()) && (await sleep(200), (await c.call('wake.status')).listening), r)
await sleep(2000); fs.writeFileSync(LOUD, ''); ok('and hears again', await until(() => wakes(c).length === 2)); fs.unlinkSync(LOUD)
r = await c.call('wake.feed', { pcm: loud.toString('base64') }); ok('sound of a client is not taken unasked', r.fed === false, r)
r = await c.call('wake.stop', { persist: true }); ok('it stops', r.stopped && r.disabled_persisted && /enabled: false/.test(yaml()) && await until(() => !open()), r)

cfg(SPEECH + 'wake_word:\n  enabled: true\n  capture: client\n  start_new_session: false\n')
r = await d.call('wake.start', { surface: 'gui' }); ok('the client can have the microphone', r.started && r.capture === 'client' && r.enabled_persisted === false, r)
for (let i = 0; i < 4; i++) ok('sound is taken', (await d.call('wake.feed', { pcm: loud.toString('base64'), sample_rate: 16000 })).fed)
ok('its phrase is heard', await until(() => wakes(d).length === 1) && wakes(d)[0].payload.start_new_session === false && !open(), d.events)
ok('while it rests nothing is taken', (await d.call('wake.feed', { pcm_b64: loud.toString('base64') })).fed === false)
const bad = async q => (await d.ask?.('wake.feed', q)) ?? await d.call('wake.feed', q).catch(e => e)
for (const q of [{}, { pcm: '!!' }, { pcm: Buffer.alloc(70000).toString('base64') }, { pcm: 'AAAA', sample_rate: 48000 }]) { const e = await bad(q); ok('bad sound is refused', (e.code ?? e.error?.code) === 4001, [q.sample_rate, e]) }
d.ws.close(); await sleep(900); r = await c.call('wake.start', { surface: 'gui' }); ok('a client that is gone keeps nothing', r.started, r); await c.call('wake.stop')
for (const [name, more, reason] of [['a bad model', 'sensitivity: 0.1', 'misconfigured'], ['a phrase that cannot be spelled', 'sensitivity: 0.2', 'unheard'], ['another surface', 'surface: cli', 'disabled_for_surface'], ['an unknown engine', 'provider: zap', 'unavailable'], ['porcupine without a key', 'provider: porcupine', 'unavailable']]) {
  cfg(SPEECH + `wake_word:\n  enabled: true\n  capture: client\n  ${more}\n`); r = await c.call('wake.start', { surface: 'gui' }); ok(name, r.started === false && r.reason === reason, r)
}
fs.writeFileSync(path.join(h.dir, '.env'), 'PORCUPINE_ACCESS_KEY=pk\n'); cfg(SPEECH + 'wake_word:\n  enabled: true\n  capture: client\n  provider: porcupine\n')
r = await c.call('wake.start', { surface: 'gui' }); told = JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').at(-1)); ok('porcupine gets its key apart', r.started && told.key === 'pk' && told.o.keyword === 'jarvis' && !/"pk"/.test(JSON.stringify(told.o)), told); await c.call('wake.stop')
cfg('wake_word:\n  enabled: true\nstt:\n  enabled: false\n'); r = await c.call('wake.start', { surface: 'gui' }); ok('it needs a way to understand', r.reason === 'unavailable' && /speech-to-text/.test(r.hint), r)
cfg(SPEECH); r = await c.call('wake.start', { surface: 'gui', persist: true, persist_if: 'false' }); ok('a later choice elsewhere holds', r.reason === 'disabled_elsewhere' && !/wake_word/.test(yaml()), r)
if (process.env.WAKE_ENV && process.env.WAKE_WAV) {
  fs.writeFileSync(path.join(bin, 'python3'), `#!/bin/sh\nexec ${process.env.WAKE_ENV}/bin/python3 "$@"\n`, { mode: 0o755 }); cfg(SPEECH + 'wake_word:\n  enabled: true\n  capture: client\n')
  r = await c.call('wake.start', { surface: 'gui' }); ok('the real engine starts', r.started, r); const s = fs.readFileSync(process.env.WAKE_WAV), from = c.events.length
  for (let i = 0; i < s.length; i += 2560) { await c.call('wake.feed', { pcm: s.subarray(i, i + 2560).toString('base64') }); await sleep(10) }
  ok('the real engine hears', await until(() => wakes(c, from).length === 1), c.events.slice(from)); await c.call('wake.stop')
}
p.kill(); await p.gone; done()
