// `/handoff telegram`: a conversation of the terminal goes on in a chat, with a fake Telegram.
// PORT is the first of three.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { PORT, model, home, start, ok, done, seen, until, base, BIN } from './lib.mjs'
await model(PORT)
const tg = spawn(process.execPath, [fileURLToPath(new URL('../gateway/telegram.mjs', import.meta.url))], { env: { ...process.env, PORT: PORT + 1 }, stdio: 'inherit' })
process.on('exit', () => tg.kill())
const T = `http://127.0.0.1:${PORT + 1}`, api = async (p, b) => (await fetch(T + p, b && { method: 'POST', body: JSON.stringify(b) })).json()
await until(async () => { try { await api('/ctl/log'); return 1 } catch { return 0 } })
const sent = async () => (await api('/ctl/log')).filter(x => x.k === 'sendMessage').map(x => x.a)
const chat = async (h, lines, env) => { const p = spawn(BIN, ['chat'], { cwd: h.work, env: { ...base(h.dir), BHERMES_HOME: h.dir, ...env } }); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.stdin.end(lines.join('\n') + '\n'); await new Promise(r => p.on('exit', r)); return o }
const words = m => typeof m.content === 'string' ? m.content : JSON.stringify(m.content)
const env = { TELEGRAM_BOT_TOKEN: '1:tok', TELEGRAM_ALLOWED_USERS: '7' }
const setup = (name, to) => { const h = home(name, PORT, `telegram:\n  base_url: ${T}\n  require_mention: false\n`); if (to) fs.writeFileSync(h.dir + '/.env', `TELEGRAM_HOME_CHANNEL=${to}\n`); return h }

// ---- what is refused ----
let h = setup('none'), o = await chat(h, ['/handoff', '/handoff nowhere', '/handoff telegram'], env)
ok('no platform', /platform required/.test(o), o); ok('an unknown one', /unknown platform 'nowhere'/.test(o), o); ok('no home chat', /no home channel/.test(o), o)
ok('not set up', /not configured/.test(await chat(h, ['/handoff telegram'], {})))

// ---- into a topic of a group, and into a private chat ----
for (const [name, to, kind] of [['group', '-1005', 'supergroup'], ['private', '7', 'private']]) {
  h = setup(name, to); const gw = start(h, ['gateway', 'run'], env); await until(() => /Telegram|connected|running/i.test(gw.err), 15000)
  await api('/ctl/clear')
  const n = seen.length; o = await chat(h, ['The secret word is PLUM. {{"final":"noted"}}', '/handoff telegram'], env)
  ok(`${name}: it was taken over`, /The gateway has it|replays/.test(o) && !/failed|No gateway/.test(o), o)
  const turn = seen.slice(n).find(x => x.body.messages.some(m => m.role === 'user' && words(m).includes('just handed off from CLI')))
  ok(`${name}: the whole conversation came along`, turn && turn.body.messages.some(m => words(m).includes('PLUM')) && turn.body.messages.some(m => m.role === 'assistant' && words(m).includes('noted')), turn?.body.messages)
  const got = await until(async () => { const s = await sent(); return s.length && s }); const last = got?.at(-1)
  ok(`${name}: the answer is in the right place`, last && String(last.chat_id) === to && (name === 'group' ? String(last.message_thread_id) === '77' : !last.message_thread_id), got)
  await api('/ctl/up', { message: { message_id: 5, date: Date.now() / 1000 | 0, text: 'and what was the word? {{"final":"plum"}}', chat: { id: +to, type: kind, title: 'Home', is_forum: name === 'group' }, from: { id: 7, first_name: 'Ann', is_bot: false }, ...(name === 'group' ? { message_thread_id: 77, is_topic_message: true } : {}) } })
  const next = await until(() => seen.find(x => seen.indexOf(x) >= n && x.body.messages.some(m => m.role === 'user' && words(m).includes('what was the word?'))), 15000)
  ok(`${name}: a message there goes on with it`, next && next.body.messages.some(m => words(m).includes('PLUM')), [next?.body.messages, gw.err.slice(-900)])
  gw.kill('SIGTERM'); await gw.gone
}
done()
