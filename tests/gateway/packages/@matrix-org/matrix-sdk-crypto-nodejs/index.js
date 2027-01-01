// Stands in for the Matrix project's library in the gateway check. "Encrypted" is base64 under a
// named key, which has to arrive in a to-device message first, as a real one would.
require('fs').readFileSync(__dirname + '/fetched')
const S = class { constructor (x) { this.x = x } toString () { return this.x } }
const RequestType = { KeysUpload: 0, KeysQuery: 1, KeysClaim: 2, ToDevice: 3, SignatureUpload: 4 }
const b64 = s => Buffer.from(s).toString('base64'), un = s => Buffer.from(s, 'base64')
class OlmMachine {
  static async initialize (user, device) { const m = new OlmMachine(); m.keys = new Set(['k1']); m.first = true; m.identityKeys = { ed25519: { toBase64: () => 'ours' } }; return m }
  async outgoingRequests () { if (!this.first) return []; this.first = false; return [{ id: 'r1', type: 0, body: '{"device_keys":{}}' }] }
  async markRequestAsSent () { return true }
  queryKeysForUsers (us) { return { id: 'r2', type: 1, body: JSON.stringify({ device_keys: Object.fromEntries(us.map(u => [u.x, []])) }) } }
  async getDevice () { return { isCrossSignedByOwner: () => true } }
  async receiveSyncChanges (events) { for (const e of JSON.parse(events)) this.keys.add(e.content.key) }
  async updateTrackedUsers (us) { this.users = us.map(u => u.x) }
  async getMissingSessions () { return null }
  async shareRoomKey (room, us) { return [{ id: 'r3', type: 3, eventType: 'm.room.encrypted', txnId: 't1', body: JSON.stringify({ messages: Object.fromEntries(us.map(u => [u.x, { '*': {} }])) }) }] }
  async encryptRoomEvent (room, type, content) { return JSON.stringify({ algorithm: 'm.megolm.v1.aes-sha2', session_id: 'k1', ciphertext: b64(JSON.stringify({ type, content: JSON.parse(content) })) }) }
  async decryptRoomEvent (ev) { const c = JSON.parse(ev).content; if (!this.keys.has(c.session_id)) throw new Error("Can't find the room key"); return { event: un(c.ciphertext).toString() } }
  close () {}
}
class EncryptedAttachment { constructor (data, info) { this.data = data; this.info = JSON.parse(info) } }
const Attachment = {
  encrypt: b => ({ encryptedData: Buffer.from(b64(b)), mediaEncryptionInfo: JSON.stringify({ v: 'v2', key: { k: 'x' }, iv: 'i', hashes: { sha256: 'h' } }) }),
  decrypt: a => { if (a.info.hashes.sha256 !== 'h') throw new Error('hash mismatch'); return un(a.data.toString()) }
}
module.exports = { RequestType, StoreType: { Sqlite: 0 }, UserId: S, DeviceId: S, RoomId: S, EncryptionSettings: class {}, DeviceLists: class {}, OlmMachine, Attachment, EncryptedAttachment }
