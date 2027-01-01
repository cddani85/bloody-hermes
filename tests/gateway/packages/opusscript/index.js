// Stands in for the sound codec in the gateway check: each packet is a frame of the same tone.
module.exports = class { decode () { const b = Buffer.alloc(3840); for (let i = 0; i < 1920; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 20)), i * 2); return b } delete () {} }
module.exports.Application = { AUDIO: 2049 }
