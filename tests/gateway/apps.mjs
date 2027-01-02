// Fake Discord (gateway socket and REST) and fake Slack (Socket Mode and Web API), as far as the
// gateway uses them. Shapes are those of the public APIs, as Hermes Agent's adapters read them.
import { accept } from './ws.mjs'
const dc = { socks: [], seq: 0, sent: [], id: 7000n, old: [] }, sl = { socks: [], ts: 0, acks: [], wait: {} }
const THREADS = {}
export const upgrade = (q, s, PORT) => {
  const p = q.url.split('?')[0]
  if (p === '/dcgw/') {
    const c = accept(q, s, {
      text: t => {
        const v = JSON.parse(t)
        if (v.op === 2) { if (v.d.token !== 'dtok') return c.close(4004); c.on = true; dc.identified = (dc.identified || 0) + 1; c.send({ op: 0, s: ++dc.seq, t: 'READY', d: { session_id: 'S1', resume_gateway_url: `ws://127.0.0.1:${PORT}/dcgw`, user: { id: '900', username: 'hermes' }, application: { id: '901', flags: 0 } } }) }
        if (v.op === 6) { c.on = true; dc.resumed = (dc.resumed || 0) + 1; for (const [n, m] of dc.sent) if (n > v.d.seq) c.send(m); c.send({ op: 0, s: ++dc.seq, t: 'RESUMED', d: {} }) }
        if (v.op === 1) c.send({ op: 11 })
        if (v.op === 4) { dc.call = v.d.channel_id; for (const m of [{ t: 'VOICE_STATE_UPDATE', d: { guild_id: v.d.guild_id, channel_id: v.d.channel_id, user_id: '900', session_id: 'VS' } }, { t: 'VOICE_SERVER_UPDATE', d: { guild_id: v.d.guild_id, token: 'VT', endpoint: 'voice.example' } }]) if (v.d.channel_id || m.t === 'VOICE_STATE_UPDATE') c.send({ op: 0, s: ++dc.seq, ...m }) }
      }, close: () => { dc.socks = dc.socks.filter(x => x !== c) }
    })
    dc.socks.push(c); c.send({ op: 10, d: { heartbeat_interval: 2000 } }); return true
  }
  if (p === '/slws') {
    const c = accept(q, s, { text: t => { const v = JSON.parse(t); if (v.envelope_id) { sl.acks.push(v.envelope_id); delete sl.wait[v.envelope_id] } }, close: () => { sl.socks = sl.socks.filter(x => x !== c) } })
    sl.socks.push(c); c.send({ type: 'hello' }); for (const k in sl.wait) c.send(sl.wait[k]); return true
  }
}
export function answer ({ q, r, p, u, a, raw, auth, J, rec, PORT }) {
  if (p === '/ctl/dc') { const v = JSON.parse(raw); const m = { op: 0, s: ++dc.seq, t: v.t, d: v.d }; dc.sent.push([dc.seq, m]); dc.socks.forEach(c => c.on && c.send(m)); return J({ n: dc.socks.length }), true }
  if (p === '/ctl/dcdrop') { dc.socks.forEach(c => c.send({ op: 7 })); return J({ identified: dc.identified, resumed: dc.resumed }), true }
  if (p === '/ctl/dcstate') return J({ identified: dc.identified, resumed: dc.resumed, n: dc.socks.length, call: dc.call }), true
  if (p === '/ctl/dcold') { dc.old = JSON.parse(raw); return J({}), true }
  if (p === '/ctl/sl') { const v = JSON.parse(raw); v.envelope_id ??= 'E' + Math.random(); sl.wait[v.envelope_id] = v; sl.socks.forEach(c => c.send(v)); return J({ n: sl.socks.length }), true }
  if (p === '/ctl/sldrop') { sl.socks.forEach(c => c.send({ type: 'disconnect', reason: 'refresh_requested' })); return J({}), true }
  if (p === '/ctl/slstate') return J({ acks: sl.acks, waiting: Object.keys(sl.wait) }), true
  if (p.startsWith('/dc/')) {
    const k = p.slice(4)
    if (k.startsWith('cdn/')) return r.end('discord file'), true
    if (!k.startsWith('interactions/') && !k.startsWith('webhooks/') && auth !== 'Bot dtok') return J({ message: '401: Unauthorized', code: 0 }, 401), true
    rec()
    if (k === 'gateway/bot') return J({ url: `ws://127.0.0.1:${PORT}/dcgw` }), true
    let m
    if ((m = k.match(/^channels\/(\d+)\/messages\/(\d+)\/threads$/))) { const id = String(++dc.id); THREADS[id] = { id, type: 11, name: a.name, parent_id: m[1], guild_id: 'G1' }; return J(THREADS[id], 201), true }
    if ((m = k.match(/^channels\/(\d+)\/threads$/))) { const id = String(++dc.id); THREADS[id] = { id, type: 11, name: a.name, parent_id: m[1], guild_id: 'G1' }; return J(THREADS[id], 201), true }
    if ((m = k.match(/^guilds\/(\d+)\/members\/(\d+)$/))) return J({ user: { id: m[2] }, roles: m[1] === '9' && m[2] === '67' ? ['R9'] : [] }), true
    if (/^channels\/\d+\/messages$/.test(k)) return J(q.method === 'GET' ? dc.old : { id: String(++dc.id) }), true
    if ((m = k.match(/^channels\/(\d+)$/))) return J(THREADS[m[1]] ?? (m[1] === '55' ? { id: '55', type: 1 } : { id: m[1], type: 0, name: 'general', guild_id: 'G1' })), true
    return J({}), true
  }
  if (p === '/sl/slfile') return r.end('slack file'), true
  if (p === '/sl/slup') { rec(); return r.end('OK'), true }
  if (p === '/sl/slback') { rec(); return J({ ok: true }), true }
  if (p.startsWith('/sl/api/')) {
    const k = p.slice(8), tok = auth.slice(7)
    rec()
    if (!['xoxb-1', 'xoxb-2', 'xapp-1'].includes(tok)) return J({ ok: false, error: 'invalid_auth' }), true
    if (k === 'auth.test') return J(tok === 'xoxb-2' ? { ok: true, user_id: 'UB2', bot_id: 'B2', team_id: 'T2', user: 'hermes', team: 'Two' } : { ok: true, user_id: 'UB', bot_id: 'B1', team_id: 'T1', user: 'hermes', team: 'One' }), true
    if (k === 'apps.connections.open') return J({ ok: true, url: `ws://127.0.0.1:${PORT}/slws` }), true
    if (k === 'chat.postMessage') return J({ ok: true, channel: a.channel, ts: `1700.${String(++sl.ts).padStart(6, '0')}` }), true
    if (k === 'users.info') return J({ ok: true, user: { name: 'ann', profile: { display_name: 'Ann' } } }), true
    if (k === 'conversations.info') return J({ ok: true, channel: { name: 'general' } }), true
    if (k === 'conversations.replies') return J({ ok: true, messages: [{ user: 'U8', text: 'said before', ts: '1.1' }] }), true
    if (k === 'files.getUploadURLExternal') return J({ ok: true, upload_url: `http://127.0.0.1:${PORT}/sl/slup`, file_id: 'F1' }), true
    return J({ ok: true }), true
  }
  return false
}
