// Stand-ins for the programs of the bot's screen: an X server that speaks RFB on its socket and draws two
// colours (or the picture in FAKE_SCREEN, raw RGBA with its size in the name, such as x.1440x900.rgba), and
// empty ones for the rest. `fakes(dir)` writes them; the test puts `dir` first on PATH.
import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'; import { fileURLToPath } from 'node:url'
const me = fileURLToPath(import.meta.url)
export function fakes(dir) {
  fs.mkdirSync(dir, { recursive: true })
  const put = (n, s) => fs.writeFileSync(path.join(dir, n), '#!/bin/sh\n' + s + '\n', { mode: 0o755 })
  put('Xvnc', `exec '${process.execPath}' '${me}' "$@"`)
  for (const n of ['xfwm4', 'xfdesktop', 'xfsettingsd', 'setxkbmap', 'xprop', 'xset', 'xsetroot', 'xdpyinfo']) put(n, 'exit 0')
  put('xauth', 'cat > /dev/null'); put('xfce4-panel', 'exec sleep 600')
  put('dbus-run-session', 'shift; export DBUS_SESSION_BUS_ADDRESS=unix:path=/nowhere; exec "$@"')
}
function serve(args) {
  const num = args[0].slice(1), at = k => args[args.indexOf(k) + 1], sock = at('-rfbunixpath'), log = path.join(path.dirname(sock), 'fake.log')
  let [w, h] = at('-geometry').split('x').map(Number), px
  const file = process.env.FAKE_SCREEN || path.join(path.dirname(process.argv[1]), 'none')
  const size = /\.(\d+)x(\d+)\.rgba$/.exec(file)
  if (size && fs.existsSync(file)) { w = +size[1]; h = +size[2]; px = fs.readFileSync(file) } else {
    px = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) { px[i * 4] = i % w < w / 2 ? 200 : 20; px[i * 4 + 1] = 60; px[i * 4 + 2] = 90; px[i * 4 + 3] = 255 }
  }
  const lock = `/tmp/.X${num}-lock`; fs.writeFileSync(lock, String(process.pid).padStart(10) + '\n')
  const end = () => { try { fs.unlinkSync(lock) } catch {}; process.exit(0) }; process.on('SIGTERM', end); process.on('SIGINT', end)
  const say = s => fs.appendFileSync(log, s + '\n')
  net.createServer(c => {
    let rx = Buffer.alloc(0), step = 0, asked = false, all = false; let dirty = null
    c.on('error', () => {}); c.write('RFB 003.008\n'); say('viewer')
    const send = (x, y, rw, rh) => {
      const head = Buffer.alloc(16); head.writeUInt16BE(1, 2); head.writeUInt16BE(x, 4); head.writeUInt16BE(y, 6); head.writeUInt16BE(rw, 8); head.writeUInt16BE(rh, 10)
      const b = Buffer.alloc(rw * rh * 4); for (let r = 0; r < rh; r++) px.copy(b, r * rw * 4, ((y + r) * w + x) * 4, ((y + r) * w + x + rw) * 4)
      // The client's own byte order: red, green, blue, then one that says nothing, as it asked for.
      c.write(Buffer.concat([head, b]))
    }
    const answer = () => { if (!asked) return; if (all) { asked = all = false; dirty = null; send(0, 0, w, h) } else if (dirty) { asked = false; const d = dirty; dirty = null; send(...d) } }
    c.on('data', d => {
      rx = Buffer.concat([rx, d])
      for (;;) {
        const t = rx[0]; let n = 0
        if (step === 0) n = 12; else if (step <= 2) n = 1; else n = { 0: 20, 2: rx.length >= 4 ? 4 + 4 * rx.readUInt16BE(2) : 4, 3: 10, 4: 8, 5: 6, 6: rx.length >= 8 ? 8 + rx.readUInt32BE(4) : 8 }[t] ?? 0
        if (!n || rx.length < n) return
        const m = rx.subarray(0, n); rx = rx.subarray(n)
        if (step === 0) { c.write(Buffer.from([1, 1])); step = 1; continue }
        if (step === 1) { c.write(Buffer.from([0, 0, 0, 0])); step = 2; continue }
        if (step === 2) { const b = Buffer.alloc(24 + 4); b.writeUInt16BE(w, 0); b.writeUInt16BE(h, 2); b[4] = 32; b[5] = 24; b[7] = 1; b.writeUInt16BE(255, 8); b.writeUInt16BE(255, 10); b.writeUInt16BE(255, 12); b[14] = 16; b[15] = 8; b.writeUInt32BE(4, 20); b.write('fake', 24); c.write(b); step = 3; continue }
        if (t === 3) { asked = true; if (!m[1]) all = true; answer() }
        if (t === 4) { say(`key ${m[1]} ${m.readUInt32BE(4)}`) }
        if (t === 5) { say(`mouse ${m[1]} ${m.readUInt16BE(2)} ${m.readUInt16BE(4)}`); if (m[1] === 1) { const x = Math.min(m.readUInt16BE(2), w - 20), y = Math.min(m.readUInt16BE(4), h - 20); for (let r = 0; r < 20; r++) for (let i = 0; i < 20; i++) px.writeUInt32BE(0x20ff20ff, ((y + r) * w + x + i) * 4); dirty = [x, y, 20, 20]; answer() } }
      }
    })
  }).listen(sock, () => fs.chmodSync(sock, 0o600))
}
if (process.argv[1] === me) serve(process.argv.slice(2))
