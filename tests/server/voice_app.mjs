// Voice in the desktop app: a real server, the real app without a window, the stand-ins of voice_mock.mjs,
// and programs in place of microphone and loudspeaker. Pictures go to $OUT. PORT+1 and PORT+2 are used.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { ok, done, model, seen, home, base, until, sleep, PORT, BIN, WIN, EXE } from './lib.mjs'
import { speech, gear } from './voice_mock.mjs'
const APP = process.env.APP || fileURLToPath(new URL('../../desktop/bhermes-desktop' + EXE, import.meta.url))
if (WIN || !fs.existsSync(APP)) { console.log('skipped: needs Linux and desktop/bhermes-desktop'); process.exit(0) }
await model(PORT + 1); const { words, spoken, script, log, conf, keys } = await speech(PORT + 2), all = []
process.on('exit', () => { for (const p of all) p.kill() })
const OUT = process.env.OUT || ''
function app(name, more, steps, prefs = {}, options = []) {
  const h = home('app' + name, PORT + 1, `${conf}voice:\n  silence_duration: 0.6\n${more}`), g = gear(h), cfg = path.join(h.dir, 'desktop.json'); keys(h)
  fs.writeFileSync(cfg, JSON.stringify({ cwd: h.work, ...prefs }))
  const p = spawn(APP, ['--shot', 'chat', path.join(OUT || h.dir, name + '.png'), ...options, ...steps.flatMap(s => ['--do', s.replace('OUT', OUT || h.dir)])], { env: { ...base(h.dir), PATH: g.path, BHERMES_HOME: h.dir, BHERMES_BIN: BIN, BHERMES_DESKTOP_CONFIG: cfg } })
  p.err = ''; p.stderr.on('data', d => p.err += d); all.push(p)
  return { h, p, ...g, end: new Promise(r => p.on('exit', c => r(c))) }
}
const last = () => JSON.stringify(seen.at(-1)?.body.messages.findLast(x => x.role === 'user')?.content ?? ''), told = re => until(() => re.test(last()), 15000)
const ONLY = process.env.ONLY || 'dictate talk live aloud wake page'

if (ONLY.includes('dictate')) {
  const t = app('dictate', '', ['until Give the agent', 'wait 700', 'click Dictate', 'until Dictating', 'shot OUT/dictating.png', 'wait 900', 'click Stop dictation', 'until buy some milk', 'gone Transcribing'])
  words.push('buy some milk'); await sleep(600); ok('no microphone by itself', !t.open()); ok('dictation opens it', await until(() => t.open())); await t.speak(600)
  ok('the words are in the field', await t.end === 0, t.p.err); ok('the microphone is closed', !t.open()); ok('nothing was sent', !/buy some milk/.test(last()))
}
if (ONLY.includes('talk')) {
  const t = app('talk', '  voice_chat_mode: chained\n', ['until Give the agent', 'click Start voice conversation', 'until Listening', 'until plain answer', 'shot OUT/talking.png', 'until And again', 'wait 700', 'click End', 'gone Listening'])
  words.push('What is new?', 'And again'); await until(() => t.open(), 20000); await sleep(400); await t.speak(); ok('a spoken message reaches the agent', await told(/What is new/), t.p.err)
  ok('its answer is spoken', await until(() => spoken.some(s => /plain answer/.test(s))) && await until(() => t.heard() > 9000), t.heard())
  await sleep(1500); await t.speak(); ok('it goes on', await told(/And again/)); ok('the app shows it all', await t.end === 0, t.p.err); ok('the microphone is closed', !t.open())
}
if (ONLY.includes('live')) {
  const t = app('live', '  voice_chat_mode: grok-live\n', ['until Give the agent', 'click Start voice conversation', 'until Grok Voice', 'until You said hello', 'shot OUT/live.png', 'until list my files', 'until plain answer', 'click Mute microphone', 'until Unmute', 'shot OUT/muted.png', 'click Unmute', 'click End', 'gone Grok Voice'], { dark: false })
  script.push('hello', 'ask: list my files'); await until(() => t.open(), 20000); await sleep(600); await t.speak(1000); await sleep(1800); await t.speak(1000)
  ok('a live voice talks and hands work over', await t.end === 0, t.p.err); ok('the agent did it', /list my files/.test(last())); ok('it was heard', t.heard() > 20000, t.heard())
}
if (ONLY.includes('aloud')) {
  const t = app('aloud', '', ['until Give the agent', 'type hi {{"final":"Good night to you."}}', 'key enter', 'until Good night to', 'until Reading aloud', 'shot OUT/reading.png', 'gone Reading aloud', 'click Read aloud', 'until Reading aloud', 'gone Reading aloud'], { more: { 'voice.aloud': '1' } })
  ok('answers are read', await t.end === 0, t.p.err); ok('twice: by itself and when asked', spoken.filter(s => /Good night/.test(s)).length === 2, spoken); ok('the microphone stayed closed', !fs.existsSync(path.join(t.h.dir, 'OPEN')))
}
if (ONLY.includes('wake')) {
  const t = app('wake', '  voice_chat_mode: chained\n', ['until Give the agent', 'click Voice options', 'until Wake word', 'shot OUT/menu.png', 'click Wake word', 'until Listening for', 'until Thinking', 'until plain answer', 'wait 500', 'click End', 'until Listening for'])
  words.push('Good morning'); await until(() => t.open(), 25000); ok('the switch is kept', await until(() => /enabled: true/.test(fs.readFileSync(path.join(t.h.dir, 'config.yaml'), 'utf8')))); await sleep(1200); await t.speak(500); await sleep(2500); await t.speak(600)
  ok('the phrase starts a talk', await told(/Good morning/), t.p.err); ok('and it listens again after it', await t.end === 0, t.p.err)
}
if (ONLY.includes('page')) for (const [name, prefs, o] of [['page-dark', {}, []], ['page-light', { dark: false }, []], ['page-narrow', {}, ['--size', '520x900']]]) {
  const t = app(name, '', ['until Give the agent', 'click Voice options', 'click Voice settings', 'until Built-in Audio'.replace('Built-in Audio', 'This computer'), 'wait 900'], prefs, o); ok(name, await t.end === 0, t.p.err)
}
done()
