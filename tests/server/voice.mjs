// Voice: live voices of xAI, ElevenLabs and Google, the chained conversation, dictation, reading aloud, the
// REST routes and both WebSockets, against stand-ins. PORT, PORT+1 and PORT+2 are used.
import fs from 'node:fs'; import path from 'node:path'
import { ok, done, model, seen, home, start, until, socket, sleep, PORT, BIN } from './lib.mjs'
import { wsServer, realtime, pcm, rms } from './voice_mock.mjs'
const V = PORT + 2, at = `http://127.0.0.1:${V}`
const logs = {}, script = [], posts = []; let refuse = null, geminiScript = [], sockets = [], dropOnce = false, tts = []
await model(PORT + 1)
const json = (r, v, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)) }
await wsServer(V, (q, r, body) => {
  posts.push({ url: q.url, headers: q.headers, body: body.toString() })
  if (refuse) return json(r, refuse.body, refuse.status)
  if (q.url === '/xai/realtime/client_secrets') return json(r, { value: 'tok-xai', expires_at: 99 })
  if (q.url === '/v1/convai/realtime/client_secrets') return json(r, { value: 'tok-eleven', expires_at: 99 })
  if (q.url === '/v1beta/auth_tokens') return json(r, { name: 'auth_tokens/abc' })
  if (q.url.startsWith('/v1beta/models?')) return json(r, { models: [{ name: 'models/zeta-live', displayName: 'Zeta', supportedGenerationMethods: ['bidiGenerateContent'] }, { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] }, { name: 'models/live-translate', supportedGenerationMethods: ['bidiGenerateContent'] }, { name: 'models/x', supportedGenerationMethods: ['generateContent'] }] })
  if (q.url.startsWith('/v1/text-to-speech/') || q.url === '/openai/audio/speech') { const j = JSON.parse(body); tts.push(j); r.writeHead(200, { 'content-type': 'audio/pcm', ...(j.input ? { 'x-audio-sample-rate': '48000' } : {}) }); const b = pcm(300, j.input ? 48000 : 24000, 2500); r.write(b.subarray(0, 1001)); setTimeout(() => r.end(b.subarray(1001)), 30); return }
  if (q.url.includes(':streamGenerateContent')) { tts.push(JSON.parse(body)); r.writeHead(200, { 'content-type': 'text/event-stream' }); for (let i = 0; i < 3; i++) r.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcm(100, 24000, 2500).toString('base64') } }] } }] }) + '\n\n'); return r.end() }
  json(r, { error: { message: 'unknown ' + q.url } }, 404)
}, c => {
  sockets.push(c); const u = new URL(c.url, at)
  if (u.pathname === '/xai/realtime') { const log = logs.xai = []; log.headers = c.headers; realtime(c, log, script, 16000); if (dropOnce) { dropOnce = false; setTimeout(() => c.sock.destroy(), 300) } return }
  if (u.pathname === '/v1/convai/realtime') { const log = logs.eleven = []; log.headers = c.headers; realtime(c, log, script, 24000); return }
  if (u.pathname.startsWith('/ws/google')) {
    const log = logs.gemini = []; log.token = u.searchParams.get('access_token'); let loud = 0, quiet = 0
    const say = t => { c.bytes(Buffer.from(JSON.stringify({ serverContent: { outputTranscription: { text: t }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm(300, 24000, 3000).toString('base64') } }] } } }))); c.send({ serverContent: { turnComplete: true } }) }
    c.on = m => {
      if (m.realtimeInput?.audio) { const b = Buffer.from(m.realtimeInput.audio.data, 'base64'); if (rms(b) > 800) { loud += b.length; quiet = 0 } else if (loud) { quiet += b.length; if (quiet > 9600) { loud = quiet = 0; const w = geminiScript.shift() || 'Hi'; c.send({ serverContent: { inputTranscription: { text: w } } }); c.send({ toolCall: { functionCalls: [{ id: 'g1', name: 'ask_hermes', args: { request: w } }] } }); say('On it.') } } return }
      log.push(m); if (m.setup) { c.send({ setupComplete: {} }); c.send({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-1234' } }) }
      if (m.realtimeInput?.text) say(m.realtimeInput.text.split('then stop: ')[1])
    }
    return
  }
  if (u.pathname === '/xai/stt') { const log = logs.stt = { bytes: 0, q: u.search, auth: c.headers.authorization }; c.opened = () => setTimeout(() => c.send({ type: 'transcript.created' }), 50); c.onbytes = b => { log.bytes += b.length; if (log.bytes > 8000 && !log.one) { log.one = 1; c.send({ type: 'transcript.partial', text: script[0]?.split(' ')[0] || 'word' }) } }; c.on = m => { if (m.type === 'audio.done') { c.send({ type: 'transcript.partial', text: script.shift() || 'nothing', is_final: true, speech_final: true }); c.send({ type: 'transcript.done' }) } }; return }
  if (u.pathname === '/eleven/speech-to-text/realtime') { const log = logs.stt = { bytes: 0, q: u.search, key: c.headers['xi-api-key'] }; c.opened = () => c.send({ message_type: 'session_started' }); c.on = m => { const b = Buffer.from(m.audio_base_64, 'base64'); log.bytes += b.length; if (b.length) c.send({ message_type: 'partial_transcript', text: 'par' }); if (m.commit) c.send({ message_type: 'committed_transcript', text: 'committed words' }) }; return }
  if (u.pathname === '/openai/realtime') { const log = logs.stt = { bytes: 0, q: u.search, auth: c.headers.authorization, all: [] }; c.on = m => { log.all.push(m); if (m.type === 'input_audio_buffer.append') { log.bytes += Buffer.from(m.audio, 'base64').length; c.send({ type: 'conversation.item.input_audio_transcription.delta', delta: 'open ' }) } if (m.type === 'input_audio_buffer.commit') c.send({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'open words' }) }; return }
  if (u.pathname === '/xai/tts') { c.on = m => { if (m.type === 'text.delta') c.text = m.delta; if (m.type === 'text.done') { tts.push({ xai: c.text, q: u.search }); for (let i = 0; i < 3; i++) c.send({ type: 'audio.delta', delta: pcm(100, 24000, 2500).toString('base64') }); c.send({ type: 'audio.done' }) } }; return }
  return false
})
const h = home('voice', PORT + 1, `voice:\n  voice_chat_mode: auto\n`)
fs.writeFileSync(path.join(h.dir, '.env'), `XAI_API_KEY=xai-secret\nELEVENLABS_API_KEY=eleven-secret\nGEMINI_API_KEY=gem-secret\nXAI_BASE_URL=${at}/xai\nGEMINI_BASE_URL=${at}/v1beta\n`)
const conf = more => fs.writeFileSync(path.join(h.dir, 'config.yaml'), `model:\n  default: mock-a\n  base_url: http://127.0.0.1:${PORT + 1}/v1\n  api_key: upstream-secret\nvoice:\n  voice_chat_mode: grok-live\n${more}`)
const TTS = `tts:\n  provider: elevenlabs\n  elevenlabs:\n    base_url: ${at}\n`, STT = `stt:\n  provider: xai\n  xai:\n    base_url: ${at}/xai\n`
conf(TTS + STT)
const p = start(h, ['serve', '--host', '127.0.0.1', '--port', String(PORT)], { HERMES_DASHBOARD_SESSION_TOKEN: 'T' })
process.on('exit', () => p.kill())
const up = await until(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok } catch { } })
ok('server is up', up, p.err + p.out)
const token = 'T'
const c = await socket(`ws://127.0.0.1:${PORT}/api/ws?token=${token}`)
const rest = async (m, u, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${u}`, { method: m, headers: { 'x-hermes-session-token': token, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return { status: r.status, j: await r.json() } }
const ev = (id, type, f = () => true, from = 0) => until(() => c.events.slice(from).find(e => e.type === 'voice.live' && e.payload.id === id && e.payload.type === type && f(e.payload)))
const loud = async (id, ms, muted = false) => { for (let t = 0; t < ms; t += 40) { await c.call('voice.live.audio', { id, audio: pcm(40, 16000, 9000).toString('base64'), muted }); await sleep(20) } }
const hush = async (id, ms) => { for (let t = 0; t < ms; t += 40) { await c.call('voice.live.audio', { id, audio: pcm(40, 16000, 0).toString('base64') }); await sleep(20) } }

// ── status and sessions over REST
let r = await rest('GET', '/api/audio/voice-live/status')
ok('status names the engine that was chosen', r.j.mode === 'grok-live' && r.j.available && r.j.engines['gemini-live'].available && !r.j.engines['gpt-live'].available && r.j.auto_candidates.length === 2, r.j)
ok('status holds no key', !/secret/.test(JSON.stringify(r.j)))
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'grok-live', history: [{ role: 'user', text: 'old words' }] })
ok('a session for xAI', r.j.ok && r.j.token === 'tok-xai' && /\/xai\/realtime\?model=grok-voice-latest/.test(r.j.url) && /old words/.test(JSON.stringify(r.j.session_update)) && !/secret/.test(JSON.stringify(r.j)), r)
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'gemini' })
ok('a session for Gemini', r.j.token === 'auth_tokens/abc' && /BidiGenerateContentConstrained$/.test(r.j.ws_url) && r.j.voice === 'Kore', r)
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'elevenlabs-live' })
ok('a session for ElevenLabs', r.j.token === 'tok-eleven' && posts.at(-1).headers['xi-api-key'] === 'eleven-secret' && !r.j.session_update.session.model, r)
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'nonsense' }); ok('an unknown engine', r.status === 400, r)
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'gpt-live', sdp: 'v=0' }); ok('no credential', r.status === 503 && /Sign in with ChatGPT/.test(r.j.detail), r)
refuse = { status: 401, body: { error: { message: 'Bad key xai-secret. More.' } } }
r = await rest('POST', '/api/audio/voice-live/session', { engine: 'grok-live' }); refuse = null
ok('a refused key is named, not shown', r.status === 502 && r.j.detail.kind === 'api_key_rejected' && r.j.detail.key === 'XAI_API_KEY' && !/xai-secret/.test(JSON.stringify(r.j)), r)
r = await rest('GET', '/api/audio/voice-live/gemini/models'); ok('models of Google that talk', r.j.models?.map(m => m.id).join() === 'gemini-3.8-live,zeta-live', r)
r = await rest('GET', '/api/audio/voice-config'); ok('voice settings, without keys', r.j.stt.mode === 'relay' && r.j.stt.streaming_conversation && !r.j.stt.streaming && r.j.tts.available && !/secret/.test(JSON.stringify(r.j)), r)
const wav = b => { const o = Buffer.alloc(44); o.write('RIFF', 0); o.writeUInt32LE(36 + b.length, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(16000, 24); o.writeUInt32LE(32000, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(b.length, 40); return 'data:audio/wav;base64,' + Buffer.concat([o, b]).toString('base64') }
r = await rest('POST', '/api/audio/speech-check', { data_url: wav(pcm(800, 16000, 20)) }); ok('nobody speaks in a quiet take', r.j.speech === false, r)
r = await rest('POST', '/api/audio/speech-check', { data_url: wav(pcm(800, 16000, 9000)) }); ok('a loud take is not ruled out', r.j.ok && r.j.speech === null, r)
const left = d => { const at = path.join(h.dir, 'cache', d); return fs.existsSync(at) ? fs.readdirSync(at) : [] }
ok('no recording is left', left('voice').length === 0, left('voice'))

// ── a live voice of xAI with a hand-off
const s = await c.call('session.create', { cwd: h.work }); const sid = s.session_id
let t = await c.call('voice.live.start', { kind: 'chat', session_id: sid })
ok('the chosen engine starts', t.kind === 'live' && t.engine === 'grok-live' && t.rate === 16000, t)
ok('it is ready', await ev(t.id, 'ready', e => e.voice === 'ara'), c.events.slice(-5))
ok('it greets', await ev(t.id, 'voice', e => e.text === 'Hey, what can I do?' && e.done), c.events.slice(-5))
ok('its sound arrives', (await ev(t.id, 'audio'))?.payload.data.length > 1000)
ok('the secret of the call is used, not the key', /xai-client-secret\.tok-xai/.test(logs.xai.headers['sec-websocket-protocol']) && !/xai-secret/.test(JSON.stringify(logs.xai.headers)))
await hush(t.id, 1700)
script.push('ask: say {{"final":"The **answer** is forty two.","wait":30}}'); await loud(t.id, 900); await hush(t.id, 700)
ok('the request is shown', await ev(t.id, 'ask', e => /say/.test(e.text)), c.events.slice(-5))
ok('the agent answers in the session', (await c.turn(sid))?.payload?.text?.includes('forty two') || (await c.turn(sid)), c.events.slice(-3))
ok('the answer is spoken word for word', await until(() => logs.xai.find(m => m.item?.type === 'force_message' && m.item.content[0].text === 'The answer is forty two.')), logs.xai.slice(-4))
ok('the call was answered', logs.xai.some(m => m.item?.type === 'function_call_output' && /working/.test(m.item.output)))
ok('the turn knows that it is spoken', seen.some(m => /delegation from a live spoken conversation/.test(JSON.stringify(m.body.messages))), seen.at(-1)?.body.messages[0])
await hush(t.id, 1700)
// change and stop
script.push('ask: long {{"steps":[[["terminal",{"command":"sleep 20"}]]],"final":"never"}}'); await loud(t.id, 900); await hush(t.id, 600)
await until(() => c.events.filter(e => e.type === 'voice.live' && e.payload.type === 'ask').length === 2); await hush(t.id, 1500)
script.push('steer: rather {{"final":"Changed."}}'); await loud(t.id, 1500); await hush(t.id, 600)
ok('a change replaces the work', await until(() => logs.xai.find(m => m.item?.type === 'force_message' && m.item.content[0].text === 'Changed.')), logs.xai.slice(-4))
ok('what was cut is not said', !logs.xai.some(m => /never/.test(JSON.stringify(m.item?.content || ''))))
await hush(t.id, 1700)
script.push('Hermes, stop.'); await loud(t.id, 900); await hush(t.id, 600)
ok('the stop phrase ends it', (await ev(t.id, 'over'))?.payload.why === 'stop phrase', c.events.slice(-3))
ok('the connection is closed', await until(() => !sockets.find(x => x.url.startsWith('/xai/realtime') && x.open)))

// ── a lost connection is made again, and a client that leaves ends the call
dropOnce = true
t = await c.call('voice.live.start', { kind: 'live', engine: 'grok', session_id: sid }); const first = await ev(t.id, 'ready')
ok('it connects again', await until(() => c.events.filter(e => e.payload?.id === t.id && e.payload.type === 'ready').length === 2, 15000), c.events.slice(-4))
const c2 = await socket(`ws://127.0.0.1:${PORT}/api/ws?token=${token}`); ok('another client cannot use it', (await c2.call('voice.live.stop', { id: t.id })).ok === false); c2.ws.close()
await c.call('voice.live.stop', { id: t.id }); ok('it ends when asked', await ev(t.id, 'over', e => !e.bad))
const c3 = await socket(`ws://127.0.0.1:${PORT}/api/ws?token=${token}`); const s3 = await c3.call('session.create', { cwd: h.work })
await c3.call('voice.live.start', { kind: 'live', engine: 'grok', session_id: s3.session_id }); await until(() => sockets.at(-1).open && c3.events.some(e => e.payload?.type === 'ready')); c3.ws.close()
ok('a client that is gone ends its call', await until(() => !sockets.find(x => x.url.startsWith('/xai/realtime') && x.open)))

// ── ElevenLabs and Gemini
if (!process.env.NOELEVEN) {
t = await c.call('voice.live.start', { kind: 'live', engine: 'elevenlabs-live', session_id: sid })
ok('ElevenLabs greets', await ev(t.id, 'voice', e => e.done && e.text === 'Hey, what can I do?'), c.events.slice(-4)); await hush(t.id, 1700)
script.push('ask: say {{"final":"Eleven is done."}}'); await loud(t.id, 900); await hush(t.id, 700)
ok('ElevenLabs speaks the result', await ev(t.id, 'voice', e => e.done && e.text === 'Eleven is done.'), c.events.slice(-6))
ok('ElevenLabs gets its secret', logs.eleven?.headers.authorization === 'Bearer tok-eleven', logs.eleven?.headers)
await c.call('voice.live.stop', { id: t.id }); await ev(t.id, 'over')
}
t = await c.call('voice.live.start', { kind: 'live', engine: 'gemini-live', session_id: sid })
ok('Gemini greets', await ev(t.id, 'voice', e => e.done && e.text === 'Hey, what can I do?'), c.events.slice(-4)); await hush(t.id, 1700)
geminiScript.push('say {{"final":"Gemini is done."}}'); await loud(t.id, 900); await hush(t.id, 900)
ok('Gemini speaks the result', await ev(t.id, 'voice', e => e.done && e.text === 'Gemini is done.'), c.events.slice(-6))
ok('Gemini gets its token', logs.gemini.token === 'auth_tokens/abc' && logs.gemini[0].setup.model === 'models/gemini-3.8-live')
await c.call('voice.live.stop', { id: t.id }); await ev(t.id, 'over')

// ── dictation
conf(TTS + STT + `  streaming: true\n`)
t = await c.call('voice.live.start', { kind: 'dictate' }); script.length = 0; script.push('dictated words')
await loud(t.id, 900); ok('words appear while one speaks', await ev(t.id, 'user', e => !e.done && e.text === 'dictated'), c.events.slice(-4))
await c.call('voice.live.end', { id: t.id })
ok('dictation ends with its words', (await ev(t.id, 'user', e => e.done))?.payload.text === 'dictated words' && await ev(t.id, 'over', e => !e.bad), c.events.slice(-4))
ok('it used the xAI wire', /sample_rate=16000&encoding=pcm&interim_results=true/.test(logs.stt.q) && logs.stt.auth === 'Bearer xai-secret' && logs.stt.bytes > 20000, logs.stt)

// ── the chained conversation
conf(''); fs.writeFileSync(path.join(h.dir, 'config.yaml'), fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8').replace('grok-live', 'chained') + TTS + STT)
tts = []; script.length = 0; script.push('say {{"final":"First sentence is here. And the second one follows it.","wait":20}}')
t = await c.call('voice.live.start', { kind: 'chat', session_id: sid }); ok('the chain starts', t.engine === 'chained' && t.kind === 'chat', t)
await hush(t.id, 200); await loud(t.id, 900); await hush(t.id, 1600)
ok('what was said is shown', await ev(t.id, 'user', e => e.done && /say/.test(e.text)), c.events.slice(-4))
ok('the answer is spoken sentence by sentence', await until(() => tts.length === 2) && tts[0].text === 'First sentence is here.' && tts[1].text === 'And the second one follows it.' && tts[1].previous_text === 'First sentence is here.', tts)
ok('its sound arrives', await ev(t.id, 'audio')); await hush(t.id, 1500)
ok('it listens again', await until(() => c.events.filter(e => e.payload?.id === t.id && e.payload.type === 'state').at(-1)?.payload.state === 'listening'), c.events.slice(-4))
// somebody speaks over the answer
script.push('say {{"final":"One sentence that is long enough. Two sentences that are long enough. Three sentences that are long enough. Four sentences."}}', 'no wait {{"final":"Waiting."}}')
let from = c.events.length; await loud(t.id, 900); await hush(t.id, 1000); await ev(t.id, 'audio', () => true, from); await hush(t.id, 700); from = c.events.length; await loud(t.id, 900)
ok('speech over the answer stops it', await ev(t.id, 'flush', () => true, from), c.events.slice(-5)); await hush(t.id, 1600)
ok('and is the next request', await ev(t.id, 'ask', e => /no wait/.test(e.text), from), c.events.slice(-5))
ok('with a note that the answer was cut', await until(() => /interrupted your previous spoken reply/.test(JSON.stringify(seen.at(-1).body.messages[0]))), seen.at(-1)?.body.messages[0])
await c.call('voice.live.stop', { id: t.id }); ok('the chain ends', await ev(t.id, 'over'))

// ── reading aloud, each engine that streams
tts = []; t = await c.call('voice.live.start', { kind: 'read', text: 'Read **this** aloud, please. `code` too.' })
ok('a text is read', await ev(t.id, 'audio') && await ev(t.id, 'over', e => !e.bad) && /^Read this aloud, please\./.test(tts[0].text), tts)
for (const [name, set, check] of [['openai', `tts:\n  provider: openai\n  openai:\n    api_key: o\n    base_url: ${at}/openai\n`, j => j.response_format === 'pcm'], ['gemini', `tts:\n  provider: gemini\n`, j => j.contents[0].parts[0].text], ['xai', `tts:\n  provider: xai\n`, j => j.xai && /codec=pcm/.test(j.q)]]) {
  conf(set + STT); tts = []; t = await c.call('voice.live.start', { kind: 'read', text: 'A sentence for the ear.' }); const over = await ev(t.id, 'over')
  const ms = c.events.filter(e => e.payload?.id === t.id && e.payload.type === 'audio').reduce((n, e) => n + Buffer.from(e.payload.data, 'base64').length / 48, 0)
  ok('speech of ' + name, over && !over.payload.bad && check(tts[0]) && Math.abs(ms - 300) < 12, { over, ms, tts })
}
conf(`tts:\n  provider: openai\n  openai:\n    api_key: o\n    base_url: http://127.0.0.1:1/v1\n` + STT); t = await c.call('voice.live.start', { kind: 'read', text: 'Nobody hears this.' })
ok('speech that fails says so', (await ev(t.id, 'over'))?.payload.bad, c.events.slice(-2))

// ── the WebSockets
const raw = u => new Promise((go, no) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}${u}${u.includes('?') ? '&' : '?'}token=${token}`); w.binaryType = 'arraybuffer'; w.got = []; w.sound = 0; w.onmessage = e => typeof e.data === 'string' ? w.got.push(JSON.parse(e.data)) : w.sound += e.data.byteLength; w.onclose = () => w.shut = true; w.onopen = () => go(w); w.onerror = no })
for (const [name, set, words] of [['elevenlabs', `stt:\n  provider: elevenlabs\n  elevenlabs:\n    base_url: ${at}/eleven\n`, 'committed words'], ['openai', `stt:\n  provider: openai\n  openai:\n    api_key: o\n    base_url: ${at}/openai\n`, 'open words']]) {
  conf(TTS + set); const w = await raw('/api/audio/transcribe-stream?purpose=conversation'); w.send('{"sample_rate":48000}'); for (let i = 0; i < 5; i++) { w.send(pcm(100, 48000, 9000)); await sleep(20) } w.send('{"eos":true}')
  ok('live words of ' + name, (await until(() => w.got.find(m => m.type === 'final')))?.transcript === words && w.got.some(m => m.type === 'partial'), w.got)
  ok('the sound was made to fit ' + name, Math.abs(logs.stt.bytes / (name === 'openai' ? 48 : 32) - 500) < 15, logs.stt)
}
{ const w = await raw('/api/audio/transcribe-stream'); ok('dictation does not stream unasked', await until(() => w.got[0]?.type === 'error'), w.got) }
{ conf(TTS + STT); tts = []; const w = await raw('/api/audio/speak-stream'); w.send('{"text":"Hello there my good friend. How"}'); await until(() => w.sound > 0); ok('speech begins before the text ends', w.got[0]?.type === 'start' && w.got[0].sample_rate === 24000 && tts.length === 1, w.got); w.send('{"text":" are you"}'); w.send('{"done":true}'); ok('speech ends with the text', await until(() => w.got.at(-1).type === 'end') && tts[1].text === 'How are you' && Math.abs(w.sound / 48 - 600) < 10, [w.got, w.sound, tts]) }
{ conf(''); fs.writeFileSync(path.join(h.dir, '.env'), ''); const w = await raw('/api/audio/speak-stream'); ok('without a provider the client speaks itself', await until(() => w.got[0]?.type === 'fallback'), w.got) }
{ const w = new WebSocket(`ws://127.0.0.1:${PORT}/api/audio/speak-stream?token=wrong`); const code = await new Promise(g => w.onclose = e => g(e.code)); ok('a stranger is not let in', code === 4401, code) }
ok('no take is left in a file', !left('audio').length && !left('voice').length, [left('audio'), left('voice')])
ok('no key in what the client got', !/xai-secret|eleven-secret|gem-secret/.test(JSON.stringify(c.events)))
p.kill(); await p.gone; done()
