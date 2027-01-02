// Stands in for @discordjs/voice in the gateway check: a call opens when both voice events of the
// gateway have come, somebody speaks when the check says so, and what is played is counted.
const fs = require('fs'), { EventEmitter } = require('events'), { Readable } = require('stream')
const AT = fs.readFileSync('../fake', 'utf8').trim(), say = (p, o) => fetch(AT + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) })
const S = exports.VoiceConnectionStatus = { Ready: 'ready', Signalling: 'signalling', Connecting: 'connecting', Disconnected: 'disconnected', Destroyed: 'destroyed' }
exports.AudioPlayerStatus = { Idle: 'idle', Playing: 'playing' }; exports.EndBehaviorType = { AfterSilence: 1 }; exports.NoSubscriberBehavior = { Play: 'play' }; exports.StreamType = { Raw: 'raw' }
exports.entersState = async (x, want, ms) => { const end = Date.now() + ms; while (x.state.status !== want) { if (Date.now() > end) throw new Error('late'); await new Promise(r => setTimeout(r, 10)) } return x }
exports.createAudioResource = s => s
exports.createAudioPlayer = () => Object.assign(new EventEmitter(), {
  state: { status: 'idle' }, stop () { this.state.status = 'idle' },
  async play (s) { this.state.status = 'playing'; let n = 0, loud = false; for await (const b of s) { n += b.length; loud ||= b.some(x => x) } await say('/dv/play', { frames: n / 3840, loud }); this.state.status = 'idle' }
})
exports.joinVoiceChannel = o => {
  const c = Object.assign(new EventEmitter(), { state: { status: S.Signalling }, receiver: { speaking: new EventEmitter(), subscribe: () => Readable.from(Array(60).fill(Buffer.from([1]))) }, subscribe () {} })
  const gone = new AbortController(); let a, b; const open = async () => { if (!a?.session_id || !b?.token) return; c.state.status = S.Ready; for (;;) { const u = await fetch(AT + '/ctl/qpull/voice', { signal: gone.signal }).then(r => r.json()).catch(() => []); if (c.state.status !== S.Ready) return; for (const x of u) c.receiver.speaking.emit('start', x) } }
  const g = o.adapterCreator({ onVoiceStateUpdate: d => { a = d; open() }, onVoiceServerUpdate: d => { b = d; open() } })
  const ask = id => g.sendPayload({ op: 4, d: { guild_id: o.guildId, channel_id: id, self_mute: false, self_deaf: false } })
  c.destroy = () => { gone.abort(); c.state.status = S.Destroyed; ask(null) }; ask(o.channelId); return c
}
