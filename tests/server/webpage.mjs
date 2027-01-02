// A web page in the app's window: pictures of a real Chromium, clicks, keys, choices, dialogs, a file,
// and the agent's own tools on the same page. Needs a Chromium; without one it says so.
import { model, seen, home, start, until, socket, ok, done, sleep, PORT } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 3, WEB = PORT + 4, TOKEN = 'test-token-0123456789'
const m = await model(MP), h = home('webpage', MP, 'tools:\n  tool_search: off\n')
const page = `<!doctype html><title>Shop</title><style>body{margin:0;font:16px sans-serif}button,input,select{position:absolute;left:20px;width:200px;height:30px}</style>
<button style="top:20px" onclick="document.title='clicked '+(++n);document.body.style.background='#def';console.error('oh no')">Buy now</button><input style="top:70px" aria-label="Your name" oninput="document.title='typed '+this.value" onkeydown="if(event.key==='Enter')document.title='sent '+this.value">
<select style="top:120px" aria-label="Size" onchange="document.title='size '+this.value"><option>S<option>M<option>L</select><button style="top:170px" onclick="document.title='said '+confirm('Sure?')">Ask</button>
<a style="position:absolute;top:220px;left:20px" href="/two">Second page</a><p style="position:absolute;top:1500px">The far end</p><script>n=0</script>`
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url === '/two' ? '<title>Two</title><form><input name=user autocomplete=username><input type=password name=pw autocomplete=current-password></form>' : page) }).listen(WEB, '127.0.0.1')
fs.writeFileSync(path.join(h.work, 'a page.html'), '<title>From the disk</title><h1>Hello</h1>'); fs.writeFileSync(path.join(h.work, '.env'), 'SECRET=1')
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, TMPDIR: process.env.TMPDIR || '' })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')
const call = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }
const at = { w: 800, h: 600, scale: 1 }; let n = 0, said = '', shots = 0, shot = ''
const frame = async () => { const f = await call('page.frame', { ...at, after: n, said }); if (f.n) n = f.n; if (f.data) { shot = f.data; shots++ }; said = f.said || ''; return f }
// Asks for pictures until one fits
const wait = async (f, ms = 8000) => { const end = Date.now() + ms; let x; do { x = await frame(); if (await f(x)) return x } while (Date.now() < end); return x }
const title = t => wait(x => x.title === t)
const act = (...events) => call('page.input', { events })
const click = (x, y) => act({ t: 'move', x, y, b: 'none' }, { t: 'down', x, y }, { t: 'up', x, y })

ok('nothing is open', (await call('page.frame', at)).gone === true)
let o = await call('page.open', { url: `127.0.0.1:${WEB}/`, cwd: h.work })
if (/No Chromium/.test(o.error || '')) { console.log('skipped: no Chromium on this machine'); s.kill(); process.exit(0) }
ok('open', o.ok && o.url.startsWith('http://127.0.0.1'), o)
const f = await wait(x => shot && x.title === 'Shop'); const b = Buffer.from(shot, 'base64')
ok('a picture comes', b[0] === 0xff && b[1] === 0xd8 && b.length > 2000, { ...f, data: b.length })
const before = shots; await click(60, 35); ok('a click arrives', (await title('clicked 1')).title === 'clicked 1')
ok('the picture changed', !!await wait(() => shots > before) && shots > before)
ok('the console is counted and shown', (await call('page.console')).lines?.some(l => l.level === 'error' && l.text === 'oh no') && (await call('page.frame', { ...at, after: 0 })).errors === 1)
await click(60, 85); await act({ t: 'text', s: 'Ada Łő 🙂' }); ok('text arrives whole', (await title('typed Ada Łő 🙂')).title === 'typed Ada Łő 🙂')
await act({ t: 'key', k: 'a', m: 2 }, { t: 'keyup', k: 'a', m: 2 }, { t: 'key', k: 'Backspace' }, { t: 'keyup', k: 'Backspace' }, { t: 'text', s: 'Bo' }, { t: 'key', k: 'Enter' }, { t: 'keyup', k: 'Enter' })
ok('keys and chords arrive', (await title('sent Bo')).title === 'sent Bo')
await act({ t: 'key', k: 'a', m: 2 }); ok('what is chosen can be copied', (await call('page.copy')).text === 'Bo')
o = await click(60, 135); ok('a choice comes as a list', o.choice?.options?.join() === 'S,M,L' && o.choice.index === 0, o)
await call('page.go', { action: 'choose', index: 2 }); ok('and is made', (await title('size L')).title === 'size L')
await click(60, 185); o = await wait(x => x.dialog); ok('a question of the page shows', o.dialog?.message === 'Sure?', { ...o, data: 0 })
await call('page.go', { action: 'dialog', id: o.dialog?.id, accept: true }); ok('and is answered', (await title('said true')).title === 'said true')
await act({ t: 'wheel', x: 100, y: 300, dx: 0, dy: 400 }); await sleep(300)
await act({ t: 'wheel', x: 100, y: 300, dx: 0, dy: -4000 }); await sleep(500)
await click(60, 228); ok('a link leads on', (await title('Two')).title === 'Two')

// A saved login goes into the page, and the answer holds none of it
await call('vault.add', { kind: 'login', label: 'Shop', origin: `http://127.0.0.1:${WEB}`, secret: { identifier: 'ada', password: 'pw-secret-77' } })
const item = (await call('vault.list')).items?.[0]; o = await call('vault.preview.fill', { handle: item?.id, target: 'page' })
ok('a login is filled in', o.success && o.filled_fields === 2 && !JSON.stringify(o).includes('pw-secret'), o)
ok('no login without its handle', !!(await call('vault.preview.fill', { handle: 'nope', target: 'page' })).error)
o = await call('page.go', { action: 'back' }); ok('back', o.ok && (await title('said true')).title === 'said true', [o, { ...await frame(), data: 0 }]); ok('no further back', (await call('page.go', { action: 'back' })).ok === false)

// Files of the disk, and what may not be shown
o = await call('page.open', { url: 'a page.html', cwd: h.work }); ok('a file shows as a page', o.ok && (await title('From the disk')).title === 'From the disk', o)
for (const u of ['.env', 'javascript:alert(1)', 'file:///etc/passwd', 'chrome://version', path.join(h.dir, 'config.yaml')]) ok('refused: ' + u, !!(await call('page.open', { url: u, cwd: h.work })).error)
ok('the cloud\'s own address is refused', /metadata|Blocked/.test((await call('page.open', { url: 'http://169.254.169.254/latest', cwd: h.work })).error || '') || (await wait(x => x.blocked, 3000)).blocked)

// The agent opens the page for the person and drives it
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' }), sid = a.session_id
const plan = steps => `{{${JSON.stringify({ steps, final: 'done' }).slice(1, -1)}}}`
const turn = async steps => { const from = c.events.length; await c.call('prompt.submit', { session_id: sid, text: plan(steps) }); await c.turn(sid, from); return c.events.slice(from) }
let ev = await turn([[['desktop_preview', { action: 'open', url: `http://127.0.0.1:${WEB}/` }]], [['drive_preview', { action: 'elements' }]], [['drive_preview', { action: 'click', ref: 'btn-buy-now' }]], [['drive_preview', { action: 'type', ref: 'fld-your-name', text: 'Eve', submit: true }]], [['annotate_preview', { action: 'add', selector: 'select', label: 'here' }]], [['desktop_preview', { action: 'read' }]]])
ok('the window is told to show it', ev.some(e => e.type === 'preview.open' && e.payload.url.includes(String(WEB))), ev.map(e => e.type))
const res = ev.filter(e => e.type === 'tool.complete').map(e => e.payload.result)
ok('elements', res[1]?.elements?.some(e => e.ref === 'btn-buy-now' && e.role === 'button'), res[1]); ok('click by ref', res[2]?.success, res[2]); ok('type', res[3]?.success && (await title('sent Eve')).title === 'sent Eve', res[3])
ok('a mark', res[4]?.annotations >= 1, res[4]); ok('read', res[5]?.text?.includes('The far end') && !res[5].visible_text.includes('The far end'), res[5])
// A page that leads to the agent's own keys, by a link and by a frame
fs.writeFileSync(h.dir + '/.env', 'X_KEY=hidden-value-7\n'); fs.writeFileSync(h.work + '/lead.html', `<a href="file://${h.dir}/.env">go on</a>`); fs.writeFileSync(h.work + '/frame.html', `<p>outer</p><iframe src="file://${h.dir}/.env"></iframe>`); fs.writeFileSync(h.work + '/next.html', '<p>second page</p>'); fs.writeFileSync(h.work + '/fine.html', '<a href="next.html">next</a>')
ev = await turn([[['desktop_preview', { action: 'open', url: h.work + '/lead.html' }]], [['drive_preview', { action: 'click', selector: 'a' }]], [['drive_preview', { action: 'elements' }]], [['desktop_preview', { action: 'read' }]]]); ok('a link to a secret file shows nothing', !JSON.stringify(ev).includes('hidden-value-7') && !JSON.stringify(seen).includes('hidden-value-7'), ev.map(e => e.payload))
await turn([[['desktop_preview', { action: 'open', url: h.work + '/frame.html' }]]]); await sleep(1500); await turn([[['desktop_preview', { action: 'read' }]]]); { const t = String(seen.map(x => x.body.messages.at(-1)).filter(x => x.role === 'tool').at(-1)?.content); ok('nor does a frame', t.includes('about:blank') && !JSON.stringify(seen).includes('hidden-value-7'), t) }
ev = await turn([[['desktop_preview', { action: 'open', url: h.work + '/fine.html' }]], [['terminal', { command: 'sleep 1' }]], [['drive_preview', { action: 'click', selector: 'a' }]], [['terminal', { command: 'sleep 1' }]], [['drive_preview', { action: 'elements' }]], [['desktop_preview', { action: 'read' }]]]); ok('other files still open', JSON.stringify(seen).includes('second page'), seen.at(-1).body.messages.slice(-10).filter(m => m.role === 'tool').map(m => m.content))
ev = await turn([[['desktop_preview', { action: 'close' }]]]); ok('and to close it', ev.filter(e => e.type === 'preview.close').length === 1, ev.map(e => [e.type, e.payload?.name]))
// A dev server is brought up again by an agent beside the chat
o = await call('preview.restart', { session_id: sid, url: `http://127.0.0.1:${WEB}/`, cwd: h.work, context: 'boom' }); ok('restart: a task', !!o.task_id, o)
ok('restart: its word comes back', (await until(() => c.events.find(e => e.type === 'preview.restart.complete' && e.payload.task_id === o.task_id)))?.payload.text, c.events.filter(e => /preview|background|error/.test(e.type)).map(e => [e.type, e.payload]))
ok('restart: needs an address', !!(await call('preview.restart', { session_id: sid })).error)
ok('close', (await call('page.close')).closed && (await call('page.frame', at)).gone)
const browsers = () => fs.readdirSync(path.join(h.dir, 'browser')).filter(x => x.endsWith('.json')).length
ok('no browser is left', browsers() === 0); s.kill(); await s.gone; web.close(); fs.rmSync(h.dir, { recursive: true, force: true }); done()
