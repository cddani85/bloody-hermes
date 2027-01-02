// Stand-ins for the speech services: one HTTP and WebSocket server that speaks the protocols of xAI,
// ElevenLabs, Google and OpenAI as far as voice needs them.
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'
export const pcm = (ms, rate, loud) => { const n = Math.round(ms * rate / 1000), b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 300 / rate) * loud), i * 2); return b }
export const rms = b => { let s = 0; const n = b.length >> 1; for (let i = 0; i < n; i++) { const v = b.readInt16LE(i * 2); s += v * v } return n ? Math.sqrt(s / n) : 0 }
const frame = (op, data) => { const b = Buffer.isBuffer(data) ? data : Buffer.from(data), n = b.length; const h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const l = Buffer.alloc(8); l.writeBigUInt64BE(BigInt(n)); return l })()]); return Buffer.concat([h, b]) }
export function wsServer(port, onhttp, onsocket) {
  const s = http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => onhttp(q, r, Buffer.concat(b))) })
  s.on('upgrade', (q, sock) => {
    const key = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    const proto = (q.headers['sec-websocket-protocol'] || '').split(',')[0].trim()
    const c = { url: q.url, headers: q.headers, sock, open: true, send: o => c.open && sock.write(frame(1, typeof o === 'string' ? o : JSON.stringify(o))), bytes: o => c.open && sock.write(frame(1 + 1, o)), close: (code, why = '') => { const b = Buffer.alloc(2 + why.length); b.writeUInt16BE(code); b.write(why, 2); sock.write(frame(8, b)); c.open = false; setTimeout(() => sock.destroy(), 50) }, on: () => {}, onbytes: () => {}, onclose: () => {} }
    if (onsocket(c) === false) { sock.end('HTTP/1.1 401 Unauthorized\r\ncontent-length: 0\r\n\r\n'); return }
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n${proto ? `Sec-WebSocket-Protocol: ${proto}\r\n` : ''}\r\n`)
    c.opened?.()
    let buf = Buffer.alloc(0), part = []
    sock.on('data', d => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        if (buf.length < 2) return
        let n = buf[1] & 127, at = 2; const fin = buf[0] & 128, op = buf[0] & 15
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4 } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10 }
        const mask = buf[1] & 128 ? buf.subarray(at, at + 4) : null; if (mask) at += 4
        if (buf.length < at + n) return
        const body = Buffer.from(buf.subarray(at, at + n)); if (mask) for (let i = 0; i < n; i++) body[i] ^= mask[i & 3]
        buf = buf.subarray(at + n)
        if (op === 8) { c.open = false; sock.end(); c.onclose(); return }
        if (op === 9) { sock.write(frame(10, body)); continue }
        if (op === 10) continue
        part.push(body); c.op = op || c.op
        if (fin) { const all = Buffer.concat(part); part = []; if (c.op === 2) c.onbytes(all); else c.on(JSON.parse(all.toString()), all.toString()) }
      }
    })
    sock.on('close', () => { if (c.open) { c.open = false; c.onclose() } }); sock.on('error', () => {})
  })
  return new Promise(go => s.listen(port, '127.0.0.1', () => go(s)))
}

// A voice after OpenAI's Realtime protocol (xAI, ElevenLabs). It counts a second of loud sound as an
// utterance, whose words are the next of `script`; "ask: X" makes it hand X off.
export function realtime(c, log, script, inRate) {
  let loud = 0, quiet = 0, n = 0, talking = false
  const reply = (words, calls = []) => {
    const id = 'item' + ++n; talking = true
    c.send({ type: 'response.created', response: { id: 'r' + n } })
    if (words) { c.send({ type: 'response.output_audio_transcript.delta', item_id: id, delta: words }); for (let i = 0; i < 5; i++) c.send({ type: 'response.output_audio.delta', item_id: id, content_index: 0, delta: pcm(100, 24000, 3000).toString('base64') }); c.send({ type: 'response.output_audio_transcript.done', item_id: id, transcript: words }) }
    for (const f of calls) c.send({ type: 'response.function_call_arguments.done', call_id: 'call' + n, name: f[0], arguments: JSON.stringify(f[1]) })
    c.send({ type: 'response.done', response: { id: 'r' + n, status: 'completed', output: calls.map(f => ({ type: 'function_call', status: 'completed', call_id: 'call' + n, name: f[0], arguments: JSON.stringify(f[1]) })) } }); talking = false
  }
  c.on = m => {
    if (m.type === 'input_audio_buffer.append') {
      const b = Buffer.from(m.audio, 'base64'), ms = b.length / 2 / inRate * 1000; log.sound = (log.sound || 0) + ms
      if (rms(b) > 800) { if (!loud) c.send({ type: 'input_audio_buffer.speech_started' }); loud += ms; quiet = 0 } else if (loud) { quiet += ms
        if (quiet > 300) { loud = 0; quiet = 0; const words = script.shift() || 'Hello.'; c.send({ type: 'input_audio_buffer.speech_stopped' }); c.send({ type: 'conversation.item.input_audio_transcription.completed', transcript: words })
          const a = /^(ask|steer): (.*)/.exec(words); if (a) reply('I will do that now.', [[a[1] + '_hermes', { [a[1] === 'ask' ? 'request' : 'message']: a[2] }]]); else if (words === 'cancel') reply('', [['cancel_hermes', {}]]); else reply('You said ' + words) } }
      return
    }
    log.push(m)
    if (m.type === 'session.update') c.send({ type: 'session.updated', session: {} })
    if (m.type === 'conversation.item.create' && m.item?.type === 'force_message') reply(m.item.content[0].text)
    if (m.type === 'conversation.item.create' && /word for word/.test(m.item?.content?.[0]?.text || '')) { const t = /then stop: (.*)<\/system>/s.exec(m.item.content[0].text); if (t) c.saying = t[1] }
    if (m.type === 'response.create' && c.saying) { const t = c.saying; c.saying = ''; reply(t) }
  }
}

// The services of a whole conversation on one port: words out of sound, sound out of words, and xAI's live
// voice. What was said comes from `words` and `script`; what was spoken goes to `spoken`.
export async function speech(port) {
  const at = `http://127.0.0.1:${port}`, words = [], spoken = [], script = [], log = []
  await wsServer(port, (q, r, body) => {
    if (q.url === '/openai/audio/transcriptions') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ text: words.shift() ?? 'Nothing planned.' })) }
    if (q.url === '/openai/audio/speech') { spoken.push(JSON.parse(body).input); r.writeHead(200, { 'content-type': 'audio/pcm' }); return r.end(pcm(300, 24000, 2500)) }
    if (q.url === '/xai/realtime/client_secrets') { r.setHeader('content-type', 'application/json'); return r.end('{"value":"tok","expires_at":99}') }
    r.writeHead(404); r.end('{}')
  }, c => { if (new URL(c.url, at).pathname !== '/xai/realtime') return false; realtime(c, log, script, 16000) })
  const conf = `stt:\n  provider: openai\n  openai:\n    api_key: k\n    base_url: ${at}/openai\ntts:\n  provider: openai\n  openai:\n    api_key: k\n    base_url: ${at}/openai\n`
  return { at, words, spoken, script, log, conf, keys: h => fs.writeFileSync(path.join(h.dir, '.env'), `XAI_API_KEY=x\nXAI_BASE_URL=${at}/xai\n`) }
}

// A microphone that gives silence, and loud sound while somebody "speaks"; a loudspeaker that writes down
// what it plays; and a wake word engine that takes any loud sound for the phrase.
export function gear(h) {
  const tools = path.join(h.dir, 'tools'), LOUD = path.join(h.dir, 'LOUD'), OPEN = path.join(h.dir, 'OPEN'), OUT = path.join(h.dir, 'OUT')
  fs.mkdirSync(tools); fs.writeFileSync(OUT, '')
  const js = (n, t) => fs.writeFileSync(path.join(tools, n), `#!${process.execPath}\nconst fs = require('fs'); if (process.argv.some(a => /^-[lL]$/.test(a))) { console.log('sysdefault:CARD=PCH\\n    Built-in Audio'); process.exit() }\n${t}`, { mode: 0o755 })
  js('arecord', `fs.writeFileSync(${JSON.stringify(OPEN)}, String(process.pid))
setInterval(() => { const b = Buffer.alloc(1280); if (fs.existsSync(${JSON.stringify(LOUD)})) for (let i = 0; i < 640; i++) b.writeInt16LE(i % 2 ? 9000 : -9000, i * 2); process.stdout.write(b) }, 40); process.stdout.on('error', () => process.exit())`)
  js('aplay', `process.stdin.on('data', d => fs.appendFileSync(${JSON.stringify(OUT)}, d)); process.stdin.on('end', () => process.exit())`)
  const env = path.join(h.dir, 'cache/wakewords/env'); fs.mkdirSync(env + '/bin', { recursive: true }); fs.writeFileSync(env + '/openwakeword.txt', 'pyopen-wakeword==1.1.0')
  fs.writeFileSync(path.join(h.dir, 'stub.mjs'), `const say = v => process.stdout.write(JSON.stringify(v) + '\\n'); say({ event: 'ready', frame_length: 1280, unheard: [] })
let b = Buffer.alloc(0), loud = 0; process.stdin.on('end', () => process.exit()); process.stdin.on('data', d => { b = Buffer.concat([b, d]); while (b.length >= 4) { const n = b.readUInt32LE(0); if (b.length < n + 4) return; const x = b.subarray(4, 4 + n); b = b.subarray(4 + n); if (!n) { loud = 0; continue } for (let i = 0; i + 1 < n; i += 2) if (Math.abs(x.readInt16LE(i)) > 5000) loud++; if (loud > 3000) { loud = 0; say({ event: 'wake', phrase: 'hey hermes', profile: '' }) } } })`)
  fs.writeFileSync(env + '/bin/python3', `#!/bin/sh\nexec ${process.execPath} ${h.dir}/stub.mjs "$@"\n`, { mode: 0o755 })
  const open = () => { try { return process.kill(+fs.readFileSync(OPEN, 'utf8'), 0) } catch { return false } }
  return { path: tools + ':' + process.env.PATH, open, heard: () => fs.statSync(OUT).size, speak: async (ms = 700) => { fs.writeFileSync(LOUD, ''); await new Promise(r => setTimeout(r, ms)); fs.unlinkSync(LOUD) } }
}
