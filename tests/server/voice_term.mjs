// Voice in the terminal, in the plain interface and on the full screen, with a stand-in microphone and
// loudspeaker, a wake word engine that hears any loud sound, and the speech services of voice_mock.mjs.
// PORT+1 and PORT+2 are used. Needs `script` (util-linux) for a terminal.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'
import { ok, done, model, seen, home, base, until, sleep, PORT, BIN, WIN } from './lib.mjs'
import { wsServer, realtime, pcm, rms } from './voice_mock.mjs'
if (WIN) { console.log('skipped on Windows'); process.exit(0) }
const V = PORT + 2, at = `http://127.0.0.1:${V}`, words = [], spoken = [], script = [], log = []
await model(PORT + 1)
await wsServer(V, (q, r, body) => {
  if (q.url === '/openai/audio/transcriptions') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ text: words.shift() ?? 'Nothing planned.' })) }
  if (q.url === '/openai/audio/speech') { spoken.push(JSON.parse(body).input); r.writeHead(200, { 'content-type': 'audio/pcm' }); return r.end(pcm(300, 24000, 2500)) }
  if (q.url === '/xai/realtime/client_secrets') { r.setHeader('content-type', 'application/json'); return r.end('{"value":"tok","expires_at":99}') }
  r.writeHead(404); r.end('{}')
}, c => { if (new URL(c.url, at).pathname !== '/xai/realtime') return false; realtime(c, log, script, 16000) })
const all = []
function house(name, more, interfaces = 'cli') {
  const h = home(name, PORT + 1), tools = path.join(h.dir, 'tools'), LOUD = path.join(h.dir, 'LOUD'), OPEN = path.join(h.dir, 'OPEN'), OUT = path.join(h.dir, 'OUT')
  fs.mkdirSync(tools); fs.writeFileSync(OUT, '')
  fs.appendFileSync(path.join(h.dir, 'config.yaml'), `display:\n  interface: ${interfaces}\nstt:\n  provider: openai\n  openai:\n    api_key: k\n    base_url: ${at}/openai\ntts:\n  provider: openai\n  openai:\n    api_key: k\n    base_url: ${at}/openai\nvoice:\n  silence_duration: 0.6\n${more}`)
  fs.writeFileSync(path.join(h.dir, '.env'), `XAI_API_KEY=x\nXAI_BASE_URL=${at}/xai\n`)
  const js = (n, t) => fs.writeFileSync(path.join(tools, n), `#!${process.execPath}\nconst fs = require('fs'); if (process.argv.some(a => /^-[lL]$/.test(a))) process.exit()\n${t}`, { mode: 0o755 })
  js('arecord', `fs.writeFileSync(${JSON.stringify(OPEN)}, String(process.pid)); process.on('exit', () => {})
setInterval(() => { const b = Buffer.alloc(1280); if (fs.existsSync(${JSON.stringify(LOUD)})) for (let i = 0; i < 640; i++) b.writeInt16LE(i % 2 ? 9000 : -9000, i * 2); process.stdout.write(b) }, 40); process.stdout.on('error', () => process.exit())`)
  js('aplay', `process.stdin.on('data', d => fs.appendFileSync(${JSON.stringify(OUT)}, d)); process.stdin.on('end', () => process.exit())`)
  const env = path.join(h.dir, 'cache/wakewords/env'); fs.mkdirSync(env + '/bin', { recursive: true }); fs.writeFileSync(env + '/openwakeword.txt', 'pyopen-wakeword==1.1.0')
  fs.writeFileSync(path.join(h.dir, 'stub.mjs'), `const say = v => process.stdout.write(JSON.stringify(v) + '\\n'); say({ event: 'ready', frame_length: 1280, unheard: [] })
let b = Buffer.alloc(0), loud = 0; process.stdin.on('end', () => process.exit()); process.stdin.on('data', d => { b = Buffer.concat([b, d]); while (b.length >= 4) { const n = b.readUInt32LE(0); if (b.length < n + 4) return; const x = b.subarray(4, 4 + n); b = b.subarray(4 + n); if (!n) { loud = 0; continue } for (let i = 0; i + 1 < n; i += 2) if (Math.abs(x.readInt16LE(i)) > 5000) loud++; if (loud > 3000) { loud = 0; say({ event: 'wake', phrase: 'hey hermes', profile: '' }) } } })`)
  fs.writeFileSync(env + '/bin/python3', `#!/bin/sh\nexec ${process.execPath} ${h.dir}/stub.mjs "$@"\n`, { mode: 0o755 })
  const p = spawn('script', ['-qfec', `stty cols 110 rows 40; exec ${BIN}`, '/dev/null'], { cwd: h.work, env: { ...base(h.dir), TERM: 'xterm-256color', PATH: tools + ':' + process.env.PATH, BHERMES_HOME: h.dir }, stdio: ['pipe', 'pipe', 'pipe'] })
  all.push(p); let raw = ''; p.stdout.on('data', d => raw += d); p.stderr.on('data', d => raw += d)
  const plain = () => raw.replace(/\x1b\[[0-9;?<>=:$]*[A-Za-z]/g, ' ').replace(/\x1b[\]P][^\x07\x1b]*(\x07|\x1b\\)/g, '')
  const x = { h, p, out: () => plain(), from: 0, mark() { x.from = plain().length }, has: re => until(() => re.test(plain().slice(x.from)), 15000), key: t => p.stdin.write(t), open: () => { try { return process.kill(+fs.readFileSync(OPEN, 'utf8'), 0) } catch { return false } },
    speak: async (ms = 700) => { fs.writeFileSync(LOUD, ''); await sleep(ms); fs.unlinkSync(LOUD) }, heard: () => fs.statSync(OUT).size, yaml: () => fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8'), files: () => fs.readdirSync(h.dir, { recursive: true }).filter(f => /\.(wav|mp3|ogg|pcm)$/.test(f)) }
  p.gone = new Promise(r => p.on('exit', r)); return x
}
process.on('exit', () => { for (const p of all) p.kill() })
const last = () => { const m = seen.at(-1)?.body.messages; return { user: JSON.stringify(m?.findLast(x => x.role === 'user')?.content ?? ''), system: JSON.stringify(m?.[0]?.content ?? '') } }
const told = re => until(() => re.test(last().user), 15000)
const ONLY = process.env.ONLY || 'cli tui draft live wake'

if (ONLY.includes('cli')) {
  const t = house('vcli', '  auto_tts: true\n')
  ok('it starts', await t.has(/Type \/help/), t.out()); await sleep(300); ok('no microphone by itself', !t.open())
  t.key('/voice status\n'); ok('status', await t.has(/Mode: +OFF[\s\S]*Audio capture: OK[\s\S]*STT provider: OK/), t.out())
  t.mark(); t.key('/voice on\n'); ok('voice mode on', await t.has(/Voice mode enabled \(TTS enabled\)[\s\S]*to start and stop listening/), t.out()); await sleep(300); ok('still no microphone', !t.open())
  words.push('What is two plus two'); t.mark(); t.key('\n'); ok('it listens', await t.has(/Recording/) && await until(() => t.open()), t.out())
  let n = seen.length; await sleep(300); await t.speak(); ok('the words reach the model', await until(() => seen.length > n) && /What is two plus two/.test(last().user), last())
  ok('with the note for speech, which is not kept', /voice/i.test(last().system.slice(-900)) && !/\[Note/.test(last().user), last().system.slice(-900))
  ok('the answer is read', await until(() => spoken.some(s => /plain answer/.test(s))) && await until(() => t.heard() > 14000), [spoken, t.heard()])
  words.push('And once more'); await sleep(900); n = seen.length; await t.speak(); ok('it goes on listening', await until(() => seen.length > n) && /once more/.test(last().user), t.out())
  ok('the former note is gone', !/once more[\s\S]*\[Note/.test(last().user))
  // Somebody types while the microphone is open.
  await sleep(1200); n = spoken.length; t.key('typed words\n'); ok('a typed message works and is read aloud', await until(() => /typed words/.test(last().user)) && await until(() => spoken.length > n), [last(), t.out().slice(-400)])
  await sleep(1200); words.push('Stop.'); t.mark(); await t.speak(); ok('the stop phrase ends it', await t.has(/Stop phrase detected/) && await until(() => !t.open()), t.out().slice(-600))
  t.mark(); t.key('/voice on\n'); await t.has(/enabled/); t.key('\n'); await until(() => t.open()); t.key('\n'); ok('the key stops listening', await t.has(/Stopped listening/) && await until(() => !t.open()), t.out().slice(-500))
  t.mark(); t.key('stop\n'); ok('a typed stop phrase', await t.has(/Stop phrase detected/))
  t.key('/quit\n'); ok('it ends', await Promise.race([t.p.gone.then(() => true), sleep(8000)]), t.out().slice(-300)); ok('no sound file stays', t.files().length === 0, t.files())
}
if (ONLY.includes('tui')) {
  const t = house('vtui', '  auto_tts: false\n  record_key: ctrl+r\n', 'tui')
  ok('the screen starts', await t.has(/Type a message/), t.out()); t.key('/voice on\r'); ok('voice on', await t.has(/Voice mode enabled[\s\S]*Ctrl-R/), t.out().slice(-900))
  words.push('Tell me a story {{"final":"once upon a time there was a fox","wait":300}}'); t.key('\x12'); ok('it listens', await until(() => t.open()), t.out().slice(-600)); await sleep(300)
  let n = seen.length; await t.speak(); ok('the words reach the model', await until(() => seen.length > n) && /Tell me a story/.test(last().user), t.out().slice(-900))
  ok('the words are shown', await t.has(/Tell me a story/))
  const s = spoken.length; await sleep(500); ok('nothing is read aloud', spoken.length === s, spoken)
  t.mark(); await t.has(/a fox|a +fox|fox/); await sleep(1500); words.push('Something else'); n = seen.length; await t.speak(); ok('and it goes on', await told(/Something else/), t.out().slice(-900))
  await sleep(1000); t.mark(); t.key('\x12'); ok('the key stops it', await until(() => !t.open()), t.out().slice(-500))
  t.key('/voice off\r'); ok('voice off', await t.has(/Voice mode disabled/), t.out().slice(-900)); t.key('\x03'); await sleep(200); t.key('\x03'); ok('it ends', await Promise.race([t.p.gone.then(() => true), sleep(8000)]))
}
if (ONLY.includes('draft')) for (const ui of ['cli', 'tui']) {
  const t = house('vdraft' + ui, '  submit_mode: draft\n', ui), enter = ui === 'cli' ? '\n' : '\r'
  await t.has(ui === 'cli' ? /Type \/help/ : /Type a message/); t.key('/voice on' + enter); await t.has(/Voice mode enabled/); t.key(ui === 'cli' ? '\n' : '\x02'); await until(() => t.open()); await sleep(300)
  words.push('draft ' + ui); t.mark(); const n = seen.length; await t.speak(); ok(ui + ': the words are written down', await t.has(new RegExp('draft ' + ui)), t.out().slice(-500)); await sleep(500); ok(ui + ': and not sent', seen.length === n)
  t.key(enter); ok(ui + ': Enter sends them', await told(new RegExp('draft ' + ui)), t.out().slice(-500)); t.p.kill()
}
if (ONLY.includes('live')) {
  const t = house('vlive', '  voice_chat_mode: grok-live\n')
  await t.has(/Type \/help/); script.push('hello there', 'ask: list my files', 'bye'); t.key('/voice on\n'); ok('a live voice is named', await t.has(/Voice mode enabled \(Grok/), t.out())
  t.key('\n'); ok('it connects', await t.has(/is listening \(grok-voice/) && await until(() => t.open()), t.out().slice(-700))
  await t.speak(1000); ok('it talks by itself', await t.has(/You: hello there[\s\S]*Voice: You said hello there/) && await until(() => t.heard() > 20000), t.out().slice(-700))
  await sleep(1200); const n = seen.length; await t.speak(1000); ok('it hands work to the agent', await until(() => seen.length > n) && /list my files/.test(last().user) && /live spoken conversation/.test(last().system), [last().user, t.out().slice(-500)])
  ok('and speaks its answer', await until(() => JSON.stringify(log).includes('plain answer')), log.slice(-3))
  t.mark(); t.key('\n'); ok('the key ends the call', await t.has(/Stopped listening/) && await until(() => !t.open()), t.out().slice(-400)); t.key('/quit\n'); ok('it ends', await Promise.race([t.p.gone.then(() => true), sleep(8000)]), t.out().slice(-300))
}
if (ONLY.includes('wake')) for (const ui of ['cli', 'tui']) {
  const t = house('vwake' + ui, '', ui), enter = ui === 'cli' ? '\n' : '\r'
  await t.has(ui === 'cli' ? /Type \/help/ : /Type a message/); await sleep(300); ok(ui + ': off by itself', !t.open())
  t.key('/wake on' + enter); ok(ui + ': it listens for the phrase', await t.has(/Wake word listening \(say "hey hermes"/) && await until(() => t.open()), t.out().slice(-700))
  ok(ui + ': the switch is kept', /wake_word:[\s\S]*enabled: true/.test(t.yaml())); await sleep(300)
  words.push('What time is it'); t.mark(); await t.speak(500); ok(ui + ': it wakes', await t.has(/Wake word detected/), t.out().slice(-700))
  await until(() => t.has(/Recording|Listening/)); await sleep(1200); let n = seen.length, s = spoken.length; await t.speak(700); ok(ui + ': the request is heard', await until(() => seen.length > n, 15000) && /What time is it/.test(last().user), t.out().slice(-700))
  ok(ui + ': and answered aloud', await until(() => spoken.length > s), spoken)
  await sleep(3500); t.mark(); await t.speak(600); ok(ui + ': then it waits for the phrase again', await t.has(/Wake word detected/), t.out().slice(-700))
  t.mark(); await sleep(500); t.key('/wake off' + enter); ok(ui + ': off', await t.has(/Wake word stopped/) && /enabled: false/.test(t.yaml()), t.out().slice(-500))
  if (ui === 'cli') t.key('/quit\n'); else { t.key('\x03'); await sleep(200); t.key('\x03') } ok(ui + ': it ends', await Promise.race([t.p.gone.then(() => true), sleep(9000)]), t.out().slice(-300))
}
done()
