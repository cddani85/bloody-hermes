// GPT-Live over WebRTC, with a stand-in that speaks it: the API's dialect and the one of a ChatGPT
// subscription. It needs the packages werift 0.29.5 and opusscript 0.1.1 in RTC_MODULES (a node_modules
// folder); without them it is skipped.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { createRequire } from 'node:module'
import { ok, done, model, seen, home, start, until, socket, sleep, PORT } from './lib.mjs'
import { pcm, rms } from './voice_mock.mjs'
const MODULES = process.env.RTC_MODULES
if (!MODULES) { console.log('skipped: RTC_MODULES is not set'); process.exit() }
const need = createRequire(path.join(MODULES, 'x.js')), { RTCPeerConnection, RTCRtpCodecParameters, MediaStreamTrack, RtpPacket, RtpHeader } = need('werift'), Opus = need('opusscript')
const V = PORT + 2, at = `http://127.0.0.1:${V}`, calls = []; let peer = null
await model(PORT + 1)
// One call: it writes down what it hears and is sent, and says things.
async function answer(sdp) {
  const pc = new RTCPeerConnection({ codecs: { audio: [new RTCRtpCodecParameters({ mimeType: 'audio/opus', clockRate: 48000, channels: 2 })] }, iceAdditionalHostAddresses: ['127.0.0.1'] })
  const me = peer = { pc, got: [], loud: 0, frames: 0, line: null, closed: false }
  const dec = new Opus(48000, 1, Opus.Application.AUDIO), enc = new Opus(48000, 1, Opus.Application.VOIP)
  const out = new MediaStreamTrack({ kind: 'audio' }); pc.addTrack(out)
  pc.onTrack.subscribe(t => t.onReceiveRtp.subscribe(p => { if (!p.payload.length) return; me.frames++; if (rms(Buffer.from(dec.decode(p.payload))) > 800) me.loud++ }))
  pc.onDataChannel.subscribe(l => { me.line = l; l.onMessage.subscribe(m => me.got.push(JSON.parse(m.toString()))) })
  pc.connectionStateChange.subscribe(s => { if (s === 'closed' || s === 'disconnected' || s === 'failed') me.closed = true })
  let seq = 1, stamp = 1
  me.say = async ms => { const b = pcm(ms, 48000, 9000); for (let i = 0; i + 1920 <= b.length; i += 1920) { out.writeRtp(new RtpPacket(new RtpHeader({ sequenceNumber: seq++, timestamp: stamp += 960, payloadType: 96, ssrc: 77 }), Buffer.from(enc.encode(b.subarray(i, i + 1920), 960)))); await sleep(18) } }
  me.send = o => me.line.send(JSON.stringify(o))
  await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer())
  await until(() => pc.iceGatheringState === 'complete', 3000)
  return pc.localDescription.sdp
}
http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', async () => {
  const j = JSON.parse(Buffer.concat(b) || '{}'); calls.push({ url: q.url, headers: q.headers, j })
  if (q.url === '/v1/live/sessions') { const sdp = await answer(j.transport.sdp); r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ session: { id: 's1' }, transport: { type: 'webrtc', sdp } })) }
  if (q.url.startsWith('/backend/codex/realtime/calls')) { const sdp = await answer(j.sdp); r.setHeader('location', '/v1/realtime/calls/rtc_9?x=1'); return r.end(sdp) }
  r.statusCode = 404; r.end('{}') }) }).listen(V, '127.0.0.1')
const h = home('rtc', PORT + 1), dir = path.join(h.dir, 'platforms/live-voice-bridge')
fs.mkdirSync(dir, { recursive: true }); fs.cpSync(MODULES, path.join(dir, 'node_modules'), { recursive: true })
fs.writeFileSync(path.join(dir, 'installed'), '{"name":"bhermes-live-voice","private":true,"type":"module","dependencies":{"opusscript":"0.1.1","werift":"0.29.5"}}')
const conf = live => fs.writeFileSync(path.join(h.dir, 'config.yaml'), `model:\n  default: mock-a\n  base_url: http://127.0.0.1:${PORT + 1}/v1\n  api_key: u\nvoice:\n  voice_chat_mode: gpt-live\n  gpt_live:\n${live}`)
const claims = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 9000, 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-1' } })).toString('base64url')
const jwt = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${claims}.sig`
fs.writeFileSync(path.join(h.dir, 'auth.json'), JSON.stringify({ credential_pool: { 'openai-codex': [{ id: '1', label: 'me', auth_type: 'oauth', access_token: jwt, refresh_token: 'rt' }] } }))
const p = start(h, ['serve', '--host', '127.0.0.1', '--port', String(PORT)], { HERMES_DASHBOARD_SESSION_TOKEN: 'T', BHERMES_CODEX_BASE_URL: `${at}/backend/codex` })
process.on('exit', () => p.kill())
ok('server is up', await until(async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok } catch { } }), p.err)
const c = await socket(`ws://127.0.0.1:${PORT}/api/ws?token=T`), sid = (await c.call('session.create', { cwd: h.work })).session_id
const ev = (id, type, f = () => true) => until(() => c.events.find(e => e.type === 'voice.live' && e.payload.id === id && e.payload.type === type && f(e.payload)), 20000)
const mic = async (id, ms, loud) => { for (let t = 0; t < ms; t += 40) { await c.call('voice.live.audio', { id, audio: pcm(40, 16000, loud).toString('base64') }); await sleep(36) } }
for (const plan of [false, true]) {
  const as = plan ? 'subscription: ' : 'API key: '
  conf(plan ? '    auth: subscription\n' : `    auth: api_key\n    api_key: live-secret\n    base_url: ${at}/v1\n`)
  const t = await c.call('voice.live.start', { kind: 'live', session_id: sid }); const ready = await ev(t.id, 'ready')
  ok(as + 'it connects', t.engine === 'gpt-live' && ready && await until(() => peer?.line), [t, c.events.slice(-3)])
  const call = calls.at(-1)
  ok(as + 'the call is opened with the right credential', plan ? call.headers.authorization === `Bearer ${jwt}` && call.headers['chatgpt-account-id'] === 'ws-1' && call.j.session.model === 'gpt-live-1.1-codex' : call.headers.authorization === 'Bearer live-secret' && call.j.session.delegation.type === 'client', [call.headers, call.j.session])
  await sleep(300); if (!plan) peer.send({ type: 'session.started' })
  const greets = await until(() => peer.got.find(m => /append/.test(m.type))); ok(as + 'it is asked to greet', greets, peer.got)
  peer.send(plan ? { type: 'output_transcript.added', item: { text: 'Hello there.' } } : { type: 'session.output_transcript.delta', delta: 'Hello there.' }); await peer.say(600)
  ok(as + 'what it says is shown', await ev(t.id, 'voice', e => e.text === 'Hello there.'), c.events.slice(-3)); const heard = await ev(t.id, 'audio')
  ok(as + 'and heard', heard && rms(Buffer.from(heard.payload.data, 'base64')) > 500, heard?.payload.data?.length)
  await mic(t.id, 1700, 0); const before = peer.loud; await mic(t.id, 800, 9000); ok(as + 'the microphone arrives', await until(() => peer.loud - before > 25), [before, peer.loud, peer.frames])
  const words = `say {{"final":"Result ${plan ? 'two' : 'one'} is here."}}`
  if (plan) { peer.send({ type: 'input_transcript.added', item: { text: words } }); peer.send({ type: 'delegation.created', item: { type: 'delegation', target: 'client', id: 'd1', content: [] } }) } else { peer.send({ type: 'session.input_transcript.delta', delta: words }); peer.send({ type: 'session.delegation.created', delegation: { id: 'd1' } }) }
  ok(as + 'the request goes to the agent', await ev(t.id, 'ask', e => /say/.test(e.text)), c.events.slice(-4)); await mic(t.id, 800, 0)
  const back = await until(() => peer.got.find(m => JSON.stringify(m).includes(`Result ${plan ? 'two' : 'one'} is here.`)))
  ok(as + 'its result goes to the voice', back && (plan ? back.delegation_item_id === 'd1' && back.channel === 'speakable' && back.type === 'delegation.context.append' : back.delegation_id === 'd1' && back.type === 'session.commentary.append'), peer.got)
  const me = peer; await c.call('voice.live.stop', { id: t.id }); ok(as + 'it hangs up', await ev(t.id, 'over', e => !e.bad) && await until(() => me.got.some(m => m.type === 'session.close')), me.got.slice(-2))
  await until(() => me.closed, 8000); await me.pc.close()
}
ok('no key is shown', !/live-secret|\.sig/.test(JSON.stringify(c.events)))
p.kill(); await p.gone; done()
