// Stands in for Photon's library in the gateway check.
import fs from 'node:fs'
const AT = fs.readFileSync('../fake', 'utf8').trim(), say = (p, o) => fetch(AT + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
let n = 0
export const space = id => ({ id, type: 'dm', send: async body => { await say('/ph/send', { chat: id, body }); return { id: 'PH' + (++n) } }, getMessage: async m => ({ id: m, react: async emoji => { await say('/ph/react', { m, emoji }); return { unsend () {} } } }) })
export const text = t => ({ type: 'text', text: t }), markdown = t => ({ type: 'markdown', text: t }), richlink = url => ({ type: 'richlink', url }), typing = s => ({ type: 'typing', s }), poll = (q, o) => ({ type: 'poll', q, o })
export const attachment = (path, o) => ({ type: 'attachment', path, ...o }), voice = (path, o) => ({ type: 'voice', path, ...o })
export async function Spectrum (o) {
  if (o.projectSecret !== 'phsec') throw new Error('not authorized')
  return { stop: async () => {}, messages: (async function * () { for (;;) for (const m of await (await fetch(AT + '/ctl/qpull/photon')).json()) yield [space(m.chat), { id: m.id, direction: 'inbound', sender: { id: m.from }, content: m.file ? { type: 'attachment', name: m.file, mimeType: 'text/plain', read: async () => Buffer.from('photon file') } : { type: 'text', text: m.text }, read: async () => say('/ph/read', { id: m.id }) }] })() }
}
