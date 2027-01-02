// Stands in for Baileys in the gateway check: what the phone gets goes to the fake servers' log, and
// what it sends comes from there.
import fs from 'node:fs'; import path from 'node:path'; import { EventEmitter } from 'node:events'
const AT = fs.readFileSync('../fake', 'utf8').trim(), say = (p, o) => fetch(AT + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
export const DisconnectReason = { loggedOut: 401 }
let fresh = ''
export const useMultiFileAuthState = async d => (fresh = fs.existsSync(path.join(d, 'creds.json')) ? '' : d, { state: { creds: { me: fs.existsSync(path.join(d, 'creds.json')) ? { id: '1555:3@s.whatsapp.net' } : undefined } }, saveCreds() {} })
export const jidNormalizedUser = x => x.replace(/:\d+(?=@)/, '')
export const decryptPollVote = v => ({ selectedOptions: v.encPayload })
export const getAggregateVotesInPollMessage = ({ message, pollUpdates }) => message.poll.values.map(name => ({ name, voters: pollUpdates[0].vote.selectedOptions.includes(name) ? ['x'] : [] }))
export const downloadMediaMessage = async m => Buffer.from('wa ' + m.key.id)
export default function () {
  const ev = new EventEmitter(); let n = 0
  const shown = v => Buffer.isBuffer(v) ? { bytes: v.length } : v
  // A phone that has not paired yet scans the code after a while.
  if (fresh) setTimeout(() => ev.emit('connection.update', { qr: '2@' + 'scan'.repeat(50) }), 20)
  setTimeout(() => { if (fresh) fs.writeFileSync(path.join(fresh, 'creds.json'), '{"me":{"id":"1555:3@s.whatsapp.net"}}'); ev.emit('connection.update', { connection: 'open' }) }, fresh ? 2500 : 20)
  const pull = async () => { for (;;) try { for (const [name, body] of await (await fetch(AT + '/ctl/wapull')).json()) ev.emit(name, body) } catch { await new Promise(r => setTimeout(r, 200)) } }
  pull()
  return {
    ev, user: { id: '1555:3@s.whatsapp.net', lid: '999:3@lid' },
    sendMessage: async (chat, body, opts) => { const id = 'WA' + (++n); await say('/wa/send', { chat, id, body: Object.fromEntries(Object.entries(body).map(([k, v]) => [k, shown(v)])), quoted: opts?.quoted?.key?.id }); return { key: { id, remoteJid: chat, fromMe: true }, message: body } },
    sendPresenceUpdate: async (on, chat) => { await say('/wa/presence', { on, chat }) }, readMessages: async k => { await say('/wa/read', k) }, groupMetadata: async () => ({ subject: 'The Group', participants: [] }),
  }
}
