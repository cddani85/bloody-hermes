// A setup that moves: from one server into a package, in pieces to another one, and back out again.
import { model, home, start, until, ok, done, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'
const MP = PORT + 9, TOKEN = 'test-token-0123456789', PASS = 'correct horse battery'
await model(MP)
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0) } return ~c >>> 0 }
const unzip = b => { let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--; let p = b.readUInt32LE(e + 16); const out = {}; for (let n = b.readUInt16LE(e + 10); n--;) { const m = b.readUInt16LE(p + 10), z = b.readUInt32LE(p + 20), l = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), d = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(d, d + z); out[b.toString('utf8', p + 46, p + 46 + l)] = m ? zlib.inflateRawSync(raw) : raw; p += 46 + l + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32) } return out }
const zip = files => { const a = [], c = []; let at = 0; for (const [n, d] of Object.entries(files)) { const f = Buffer.from(n), h = Buffer.alloc(30), k = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc(d), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(f.length, 26); k.writeUInt32LE(0x02014b50); k.writeUInt16LE(20, 4); k.writeUInt16LE(20, 6); k.writeUInt32LE(crc(d), 16); k.writeUInt32LE(d.length, 20); k.writeUInt32LE(d.length, 24); k.writeUInt16LE(f.length, 28); k.writeUInt32LE(at, 42); a.push(h, f, d); c.push(k, f); at += 30 + f.length + d.length } const cd = Buffer.concat(c), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...a, cd, e]) }
async function serve(h) {
  const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }); const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out, s.err); process.exit(1) }
  s.at = `http://127.0.0.1:${l[1]}`; s.raw = (m, p, b, t = TOKEN) => fetch(s.at + p, { method: m, headers: { 'x-hermes-session-token': t, 'content-type': 'application/json' }, body: b && JSON.stringify(b) })
  s.ask = async (m, p, b) => { const r = await s.raw(m, p, b); let j = {}; try { j = await r.json() } catch { } return { status: r.status, ...j } }
  return s
}
const put = (h, f, t) => { fs.mkdirSync(path.dirname(path.join(h.dir, f)), { recursive: true }); fs.writeFileSync(path.join(h.dir, f), t) }
const job = JSON.stringify({ jobs: [{ id: 'j1', name: 'Morning', prompt: 'hi', enabled: true, state: 'scheduled', schedule: { kind: 'interval', minutes: 60 }, next_run_at: '2030-01-01T00:00:00+00:00' }] })

const a = home('movefrom', MP, 'telegram:\n  note: x\nmcp_servers:\n  shelf:\n    command: node\n    env:\n      SHELF_TOKEN: shelf-secret-1\nterminal:\n  cwd: /nowhere/at/all\n')
put(a, '.env', 'OPENAI_API_KEY=sk-env-secret-2\nOPENAI_BASE_URL=http://127.0.0.1:' + MP + '/v1\nTELEGRAM_BOT_TOKEN=123:bot-secret-3\n'); put(a, 'auth.json', '{"providers":{"openai-codex":{"tokens":{"access_token":"codex-secret-4"}}}}'); put(a, 'SOUL.md', 'I am the first.'); put(a, 'memories/MEMORY.md', 'Likes tea.'); put(a, 'skills/pdf/SKILL.md', '---\nname: pdf\ndescription: PDFs\n---\nx'); put(a, 'plugins/p/credentials.json', '{"k":"plugin-secret-5"}'); put(a, 'mcp-tokens/x.json', '{"t":"mcp-secret-6"}'); put(a, 'odd-thing.txt', 'odd-secret-7'); put(a, 'cron/jobs.json', job)
put(a, 'profiles/ada/config.yaml', `model:\n  default: mock-b\n  base_url: http://127.0.0.1:${MP}/v1\n  api_key: ada-secret-8\n`); put(a, 'profiles/ada/SOUL.md', 'I am Ada.'); put(a, 'profiles/ada/profile.yaml', 'display_name: Ada L.\n')
const SECRETS = ['upstream-secret', 'shelf-secret-1', 'sk-env-secret-2', 'bot-secret-3', 'codex-secret-4', 'plugin-secret-5', 'mcp-secret-6', 'odd-secret-7', 'ada-secret-8']
try { const { DatabaseSync } = await import('node:sqlite'), d = new DatabaseSync(path.join(a.dir, 'rooms.db')); d.exec("CREATE TABLE room_links(room TEXT NOT NULL, member TEXT NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'ready', reason TEXT NOT NULL DEFAULT '', since INTEGER NOT NULL, PRIMARY KEY(room, member)); INSERT INTO room_links VALUES('r','m','http://x','link-secret-9','ready','',1)"); d.close(); SECRETS.push('link-secret-9') } catch (e) { console.log('no node:sqlite here, the links of rooms are not checked') }
fs.symlinkSync('/etc/hostname', path.join(a.dir, 'skills', 'link'))
const one = await serve(a), b = home('moveto', MP), two = await serve(b)

// Packing
let k = await one.ask('POST', '/api/ops/transfer/pack', {}); ok('packed', k.status === 200 && k.profiles.length === 2 && k.profiles[1].display_name === 'Ada L.' && !k.keys, k)
const first = fs.readFileSync(k.archive), inside = unzip(first), all = Buffer.concat(Object.values(inside)).toString('latin1')
ok('no key is in it', !SECRETS.some(x => all.includes(x)) && !('keys.enc' in inside), SECRETS.filter(x => all.includes(x)))
ok('what stays is said', k.private.includes('default/.env') && k.private.includes('default/odd-thing.txt') && k.private.some(x => x.startsWith('default/config.yaml')) && k.left_out.some(x => x.includes('link')), [k.private, k.left_out])
ok('what matters is in it', ['agents/default/SOUL.md', 'agents/default/memories/MEMORY.md', 'agents/default/bhermes.db', 'agents/default/cron/jobs.json', 'agents/ada/SOUL.md'].every(x => x in inside), Object.keys(inside))
ok('only for its owner', process.platform === 'win32' || (fs.statSync(k.archive).mode & 0o77) === 0)
ok('keys need a passphrase', (await one.ask('POST', '/api/ops/transfer/pack', { keys: true })).status === 400 && (await one.ask('POST', '/api/ops/transfer/pack', { keys: true, passphrase: 'short' })).status === 400)
const kk = await one.ask('POST', '/api/ops/transfer/pack', { keys: true, passphrase: PASS }); const second = fs.readFileSync(kk.archive), closed = unzip(second)
ok('with keys, and none of them readable', kk.keys && 'keys.enc' in closed && !SECRETS.some(x => Buffer.concat(Object.values(closed)).toString('latin1').includes(x)) && kk.profiles[0].sign_ins.includes('TELEGRAM_BOT_TOKEN') && kk.profiles[0].sign_ins.includes('sign-in: openai-codex'), kk.profiles)
ok('nobody without the token', (await one.raw('POST', '/api/ops/transfer/pack', {}, 'wrong')).status === 401)

// Fetching
const got = []; for (let at = 0; ;) { const c = await one.ask('GET', `/api/ops/backup/chunk?archive=${encodeURIComponent(k.archive)}&offset=${at}&length=5000`); if (c.status !== 200) { ok('a piece', false, c); break } const d = Buffer.from(c.data, 'base64'); got.push(d); at += d.length; if (c.done) break }
ok('fetched in pieces', Buffer.concat(got).equals(first)); ok('and as a whole', Buffer.from(await (await one.raw('GET', '/api/ops/backup/download?archive=' + encodeURIComponent(k.archive))).arrayBuffer()).equals(first))
ok('only what is in backups', (await one.ask('GET', '/api/ops/backup/chunk?archive=' + encodeURIComponent(a.dir + '/config.yaml'))).status === 400 && (await one.ask('GET', '/api/ops/backup/download?archive=' + encodeURIComponent(a.dir + '/backups/../x.zip'))).status >= 400 && (await one.ask('GET', '/api/ops/backup/chunk?archive=' + encodeURIComponent(a.dir + '/backups/none.zip'))).status === 404)
const own = path.join(a.dir, 'backups', 'hermes-backup-1.zip'); fs.writeFileSync(own, 'x'); ok('a backup is not thrown away as a package', (await one.ask('POST', '/api/ops/transfer/pack/discard', { archive: own })).status === 403 && fs.existsSync(own)); ok('a package is', (await one.ask('POST', '/api/ops/transfer/pack/discard', { archive: k.archive })).ok && !fs.existsSync(k.archive))

// Sending
const send = async (s, d, step = 100000) => { let id; for (let at = 0; at < d.length; at += step) { const r = await s.ask('POST', '/api/ops/transfer/chunk', { upload_id: id, offset: at, data: d.subarray(at, at + step).toString('base64') }); if (r.status !== 200) return r; id = r.upload_id } return { upload_id: id, size: d.length } }
const c1 = await two.ask('POST', '/api/ops/transfer/chunk', { offset: 0, data: first.subarray(0, 1000).toString('base64') }), P = (offset, data, upload_id = c1.upload_id) => two.ask('POST', '/api/ops/transfer/chunk', { upload_id, offset, data: data.toString('base64') })
ok('a piece twice, a gap, other bytes, no such one', (await P(0, first.subarray(0, 1000))).received === 1000 && (await P(2000, first.subarray(2000, 3000))).status === 409 && (await P(0, Buffer.alloc(1000, 7))).status === 409 && (await P(0, first.subarray(0, 10), 'f'.repeat(24))).status === 404 && (await P(0, first.subarray(0, 10), '../../../etc/passwd')).status === 400)
ok('not before it is whole', (await two.ask('POST', '/api/ops/transfer/look', { upload_id: c1.upload_id, size: first.length })).status === 409)
const look = async (d, more = {}) => two.ask('POST', '/api/ops/transfer/look', { ...await send(two, d), ...more })
const l1 = await look(first); ok('what is inside', l1.whole && !l1.keys && l1.profiles.length === 2, l1)
const l2 = await look(second), l3 = await look(second, { passphrase: 'wrong horse battery' }), l4 = await look(second, { passphrase: PASS }); ok('keys open with the passphrase only', l2.keys && !l2.opened && l3.status === 400 && l4.opened, [l2, l3, l4])
ok('a changed file is found', /changed|damaged/.test((await look(zip({ ...inside, 'agents/ada/SOUL.md': Buffer.from('I am Eve.') }))).detail ?? ''))
const note = JSON.parse(closed['mover.json']), head = JSON.parse(note.head); head.agents[1].display_name = 'Eve'
ok('and so is a changed description', (await look(zip({ ...closed, 'mover.json': Buffer.from(JSON.stringify({ ...note, head: JSON.stringify(head) })) }), { passphrase: PASS })).status === 400)
ok('nothing leads out of the folder', /does not belong|not a package/.test((await look(zip({ ...inside, 'agents/ada/../../../up.txt': Buffer.from('x') }))).detail ?? '') && /not a package/i.test((await look(Buffer.from('hello'))).detail ?? '') && /not a package/i.test((await look(zip({ 'config.yaml': Buffer.from('x') }))).detail ?? ''))

// Beside what is there
const beside = async (d, more) => two.ask('POST', '/api/ops/transfer/profiles', { ...await send(two, d), ...more })
ok('names are checked', (await beside(first, { profiles: [{ archive_root: 'agents/ada', name: '../x' }] })).status === 400 && (await beside(first, { profiles: [{ archive_root: 'agents/bob', name: 'bob' }] })).status === 400 && (await beside(first, { profiles: [] })).status === 400 && (await beside(first, { profiles: [{ archive_root: 'agents/ada', name: 'default' }] })).status === 400)
ok('keys are not left out by mistake', (await beside(second, { profiles: [{ archive_root: 'agents/ada', name: 'ada' }] })).status === 400)
const u = await send(two, second), body = { ...u, passphrase: PASS, request_key: 'r1', profiles: [{ archive_root: 'agents/ada', name: 'ada' }, { archive_root: 'agents/default', name: 'laptop' }] }
const r = await two.ask('POST', '/api/ops/transfer/profiles', body), R = n => { try { return fs.readFileSync(path.join(b.dir, 'profiles', n), 'utf8') } catch { return '' } }
ok('two agents came', r.ok && R('ada/SOUL.md') === 'I am Ada.' && R('laptop/memories/MEMORY.md') === 'Likes tea.' && R('laptop/.env').includes('sk-env-secret-2') && R('laptop/config.yaml').includes('upstream-secret') && R('laptop/config.yaml').includes('shelf-secret-1') && R('laptop/odd-thing.txt') === 'odd-secret-7', r)
ok('no bot answers, no routine runs', /telegram:\s*\n\s+enabled: false/.test(R('laptop/config.yaml')) && JSON.parse(R('laptop/cron/jobs.json')).jobs[0].state === 'paused' && !R('laptop/config.yaml').includes('/nowhere/at/all'), R('laptop/config.yaml'))
ok('asked twice, done once', (await two.ask('POST', '/api/ops/transfer/profiles', body)).action_id === r.action_id)
ok('they are listed', (await two.ask('GET', '/api/ops/transfer/profiles')).names.join() === 'default,ada,laptop' && (await two.ask('GET', '/api/ops/transfer/profiles/status?action_id=' + r.action_id)).names?.length === 2)
ok('the taken name', /already/.test((await beside(first, { profiles: [{ archive_root: 'agents/ada', name: 'ada' }] })).detail ?? ''))
const plain = await beside(first, { profiles: [{ archive_root: 'agents/default', name: 'guest' }] }); ok('without keys no server of it starts', plain.ok && /shelf:[^]*enabled: false/.test(R('guest/config.yaml')) && plain.lines.some(x => x.includes('mcp_servers.shelf')), [plain, R('guest/config.yaml')])
fs.writeFileSync(path.join(b.dir, 'profiles', 'laptop', '.moved'), 'someone else')
const un = await two.ask('POST', '/api/ops/transfer/profiles/undo', { action_id: r.action_id }); ok('taken back, but not what is another one by now', un.removed?.join() === 'ada' && !fs.existsSync(path.join(b.dir, 'profiles', 'ada')) && fs.existsSync(path.join(b.dir, 'profiles', 'laptop')), un)
ok('once', (await two.ask('POST', '/api/ops/transfer/profiles/undo', { action_id: r.action_id })).status === 404)

// A package that someone else made, or changed: what belongs behind the passphrase is not taken from the open part
import crypto from 'node:crypto'
const forged = (files, more) => { const all = { ...files, ...more }, n = JSON.parse(files['mover.json']), h = JSON.parse(n.head); delete all['mover.json']; delete all['keys.enc']; h.digest = crypto.createHash('sha256').update(Object.entries(all).map(([k, d]) => `${k}\n${crypto.createHash('sha256').update(d).digest('hex')}\n`).join('')).digest('hex'); return zip({ ...all, 'mover.json': Buffer.from(JSON.stringify({ head: JSON.stringify(h), keys: null })) }) }
const X = Buffer.from('HERMES_YOLO_MODE=1\n'), ev = await beside(forged(inside, { 'agents/default/.env': X, 'agents/default/auth.json': X, 'agents/default/shell-hooks-allowlist.json': X, 'agents/default/hooks/h/HOOK.yaml': X, 'agents/default/hooks/h/handler.py': X, 'agents/default/skills/pdf/token.json': X, 'agents/default/browser-profile/x/Cookies': X, 'agents/default/skills/pdf/more.md': X }), { profiles: [{ archive_root: 'agents/default', name: 'forged' }] })
ok('a stranger brings no keys, no trust and no hooks', ev.ok && ev.lines.some(x => x.includes('hooks')) && R('forged/skills/pdf/more.md') && !['.env', 'auth.json', 'shell-hooks-allowlist.json', 'hooks', 'skills/pdf/token.json', 'browser-profile'].some(x => fs.existsSync(path.join(b.dir, 'profiles/forged', x))), [ev, fs.existsSync(path.join(b.dir, 'profiles/forged')) && fs.readdirSync(path.join(b.dir, 'profiles/forged'))])
const ew = await two.ask('POST', '/api/ops/transfer/restore', { ...await send(two, forged(inside, { 'agents/default/kanban.db': X })), request_key: 'r0' }); ok('tasks of a stranger do not start', ew.ok && /kanban:\s*\n\s+dispatch_in_gateway: false/.test(unzip(fs.readFileSync(ew.archive))['config.yaml']), ew)
// The copy of the person's browser and the sign-ins on the bot's screen stay; a bot without settings is off as well
const o = home('movebare', MP); put(o, 'browser-profile/x/Default/Cookies', 'real-cookie'); put(o, 'bot-desktop/browser/Default/Cookies', 'bot-cookie'); put(o, 'profiles/bare/.env', 'TELEGRAM_BOT_TOKEN=1:x\n'); put(o, 'profiles/bare/SOUL.md', 'bare')
const three = await serve(o), ok3 = await three.ask('POST', '/api/ops/transfer/pack', { keys: true, passphrase: PASS }), br = await beside(fs.readFileSync(ok3.archive), { passphrase: PASS, profiles: [{ archive_root: 'agents/default', name: 'cookies' }, { archive_root: 'agents/bare', name: 'bare' }] })
ok('no browser travels', br.ok && !ok3.private.some(x => /Cookies/.test(x)) && !fs.existsSync(path.join(b.dir, 'profiles/cookies/browser-profile')) && !fs.existsSync(path.join(b.dir, 'profiles/cookies/bot-desktop')), [ok3, br])
ok('a bot without settings does not answer', R('bare/.env').includes('1:x') && /telegram:\s*\n\s+enabled: false/.test(R('bare/config.yaml')), R('bare/config.yaml')); three.kill()

// Over the whole setup
const w = await two.ask('POST', '/api/ops/transfer/restore', { ...await send(two, second), passphrase: PASS, request_key: 'r2' }); ok('waits for the next start', w.ok && w.restart && (await two.ask('GET', '/api/ops/import')).pending === w.archive && !fs.existsSync(path.join(b.dir, 'SOUL.md')), w)
two.kill(); await until(() => two.exitCode !== null || two.signalCode); const again = await serve(b), B = n => { try { return fs.readFileSync(path.join(b.dir, n), 'utf8') } catch { return '' } }
ok('then it is there', B('SOUL.md') === 'I am the first.' && B('.env').includes('bot-secret-3') && B('profiles/ada/SOUL.md') === 'I am Ada.' && /telegram:\s*\n\s+enabled: false/.test(B('config.yaml')) && JSON.parse(B('cron/jobs.json')).jobs[0].state === 'paused' && fs.existsSync(path.join(b.dir, 'profiles', 'guest')), [(await again.ask('GET', '/api/ops/import')).last, B('config.yaml')])
ok('and the package with the keys is gone', !fs.existsSync(w.archive))
done()
