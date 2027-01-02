// Broken and hostile input: the server must answer or hang up, and go on serving everyone else.
import { model, home, start, until, socket, ok, done, sleep, PORT } from './lib.mjs'
import net from 'node:net'; import fs from 'node:fs'
const MP = PORT + 51, T = 'test-token-0123456789', m = await model(MP), h = home('hostile', MP)
// Every method is called with odd arguments below: none may reach a package manager of this machine.
const safe = h.dir + '/safe'; fs.mkdirSync(safe); for (const x of ['sudo', 'apt-get', 'dnf', 'pacman', 'brew']) fs.writeFileSync(`${safe}/${x}`, `#!/bin/sh\necho "$0 $*" >> ${h.dir}/installed\nexit 1\n`, { mode: 0o755 })
const s = start(h, ['serve', '--port', '0'], { PATH: safe + ':' + process.env.PATH, HERMES_DASHBOARD_SESSION_TOKEN: T }), port = +(await until(() => /READY port=(\d+)/.exec(s.out)))[1]
const raw = (data, ms = 1500) => new Promise(r => { const c = net.connect(port, '127.0.0.1'); let b = ''; c.on('data', d => b += d); c.on('close', () => r(b)); c.on('error', () => r(b)); for (const x of [].concat(data)) c.write(x); setTimeout(() => { c.destroy(); r(b) }, ms) })
const fine = async () => { try { return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok } catch { return false } }
const H = `Host: 127.0.0.1:${port}\r\nX-Hermes-Session-Token: ${T}\r\n`, get = p => fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'x-hermes-session-token': T } })
for (const [n, d] of Object.entries({ garbage: '\x00\xff\x16\x03\r\n\r\n', 'no version': 'GET /\r\n\r\n', 'long line': 'GET /' + 'a'.repeat(200000) + ' HTTP/1.1\r\n\r\n', 'many headers': 'GET / HTTP/1.1\r\n' + 'a: b\r\n'.repeat(20000) + '\r\n', 'huge length': `POST /api/config HTTP/1.1\r\n${H}Content-Length: 99999999999999999999\r\n\r\n`, 'negative length': `POST /api/config HTTP/1.1\r\n${H}Content-Length: -5\r\n\r\n`, 'two lengths': `POST /api/config HTTP/1.1\r\n${H}Content-Length: 2\r\nContent-Length: 3\r\n\r\n{}`, 'length and chunks': `POST /api/config HTTP/1.1\r\n${H}Content-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n`, 'bad chunk': `POST /api/config HTTP/1.1\r\n${H}Transfer-Encoding: chunked\r\n\r\nffffffffffffffff\r\nx`, 'bad percent': `GET /api/fs/stat?path=%zz%e0%80 HTTP/1.1\r\n${H}\r\n`, 'no host': 'GET /api/status HTTP/1.1\r\n\r\n', 'two hosts': `GET /api/config HTTP/1.1\r\n${H}Host: evil.com\r\n\r\n` })) { const b = await raw(d, 700); ok(n, await fine() && !/^HTTP\/1.1 200/.test(b.replace(/^HTTP\/1.1 200[^]*$/, x => n === 'bad percent' ? '' : x)), b.slice(0, 200)) }
ok('a big body without the key is not taken', (await raw(`POST /api/config HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Length: 200000000\r\n\r\n`, 700)).startsWith('HTTP/1.1 413'))
ok('with the key it is waited for', (await raw(`POST /api/config HTTP/1.1\r\n${H}Content-Length: 200000000\r\n\r\n`, 700)) === '')
ok('split request', (await raw([...`GET /api/status HTTP/1.1\r\n${H}Connection: close\r\n\r\n`])).includes('200'))
// Frames
const key = `GET /api/ws?token=${T} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`
ok('handshake', (await raw(key, 400)).includes('s3pPLMBiTxaQ9kYGzzhZRbK+xOo='))
for (const [n, f] of Object.entries({ unmasked: [0x81, 2, 97, 98], 'bad opcode': [0x83, 0x80, 0, 0, 0, 0], 'reserved bits': [0xf1, 0x80, 0, 0, 0, 0], 'huge frame': [0x81, 0xff, 0x7f, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 0], 'long ping': [0x89, 0xfe, 0x01, 0, 0, 0, 0, 0], 'lone continuation': [0x80, 0x80, 0, 0, 0, 0], 'bad text': [0x81, 0x81, 0, 0, 0, 0, 0xff], 'short close': [0x88, 0x81, 0, 0, 0, 0, 1] })) { await raw([key, Buffer.from(f)], 400); ok('frame: ' + n, await fine()) }
const post = (p, b) => fetch(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers: { 'x-hermes-session-token': T, 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => ({}))
for (const [n, f] of Object.entries({ 'export without a name': () => post('/api/profiles/export', {}), 'export to é': () => post('/api/profiles/default/export', { output: 'ééé' }), 'import of é': () => post('/api/profiles/import', { archive: 'ééé' }), 'far page': () => get('/api/profiles/sessions?offset=9223372036854775807') })) { await f().catch(() => 0); ok(n, await fine()) }
const c = await socket(`ws://127.0.0.1:${port}/api/ws?token=${T}`); await c.event('gateway.ready')
const deep = '{"jsonrpc":"2.0","id":9001,"method":"session.list","params":' + '['.repeat(200000) + ']'.repeat(200000) + '}'
c.send(deep); await sleep(300); ok('deep JSON', await fine())
const a = await c.call('session.create', {})
for (const x of ['null', '[]', '1', '"x"', '{}', '{"jsonrpc":"2.0","id":{},"method":"session.list"}', '{"jsonrpc":"2.0","method":5,"id":1}']) c.send(x)
const methods = [...fs.readFileSync(new URL('../../docs/desktop-protocol.md', import.meta.url), 'utf8').matchAll(/^\| ([a-z_]+\.[a-z_.]+) \|/gm)].map(x => x[1])
const odd = [null, [], 'x', { session_id: 5 }, { session_id: a.session_id, text: 7, key: null, value: {}, path: '\u0000', limit: -9e18, count: 9e18, offset: -1, messages: [1, null], questions: 3, last_seen: 1e300, name: '', word: '\ud800', command: ' ', cwd: '/\n' }, { session_id: a.session_id, limit: 1.5, text: '', command: '/' + 'x'.repeat(9999), path: '../'.repeat(2000), key: 'model', value: '', data_url: 'data:,%', content_base64: '!!' , filename: '../../x' }]
for (const n of methods) { if (/^session\.(close|delete)$/.test(n)) continue; for (const p of odd) { const r = await Promise.race([c.raw(n, p), sleep(6000)]); if (!r) { ok('answers ' + n, false, p); break } } if (s.exitCode !== null) { ok('survives ' + n, false, s.err.slice(-500)); break } }
ok(`${methods.length} methods with odd arguments`, await fine())
ok('no package manager was called', !fs.existsSync(h.dir + '/installed'), (() => { try { return fs.readFileSync(h.dir + '/installed', 'utf8') } catch { return '' } })())
// Files
fs.symlinkSync(h.dir + '/config.yaml', h.work + '/innocent.txt'); fs.writeFileSync(h.dir + '/.env', 'X_KEY=hidden-value\n'); fs.symlinkSync(h.dir + '/.env', h.work + '/b.txt'); fs.symlinkSync(h.dir, h.work + '/dir')
for (const p of [h.work + '/b.txt', h.work + '/dir/.env', h.work + '/x/../dir/.env', h.dir + '/../' + h.dir.split('/').pop() + '/.env']) for (const k of ['read-text', 'read-data-url', 'download']) { const t = await (await get(`/api/fs/${k}?path=${encodeURIComponent(p)}`)).text(); ok(`${k} ${p}`, !t.includes('hidden-value') && !t.includes(Buffer.from('X_KEY=hidden-value\n').toString('base64')), t.slice(0, 100)) }
fs.mkdirSync(h.dir + '/bot-desktop/browser/Default', { recursive: true }); fs.writeFileSync(h.dir + '/bot-desktop/browser/Default/Cookies', 'hidden-value')
ok('sign-ins on the bot\'s screen are not readable', (await get(`/api/fs/read-text?path=${encodeURIComponent(h.dir + '/bot-desktop/browser/Default/Cookies')}`)).status === 403)
ok('a pipe or device does not block', await Promise.race([get('/api/fs/read-text?path=/dev/zero').then(r => r.status >= 400), sleep(3000)]))
// A client that never reads, and many that say nothing
const lazy = net.connect(port, '127.0.0.1').on('error', () => {}); lazy.write(key); lazy.pause(); const idle = Array.from({ length: 200 }, () => net.connect(port, '127.0.0.1').on('error', () => {})); await sleep(300); ok('with 200 silent clients', await fine())
idle.forEach(x => x.destroy()); lazy.destroy(); ok('still up', s.exitCode === null && !s.err.trim(), s.err.slice(-800)); s.kill(); ok('ends', await Promise.race([s.gone.then(() => 1), sleep(5000)])); m.close(); m.closeAllConnections(); done()
