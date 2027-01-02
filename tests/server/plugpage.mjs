// The page of a plugin in the app's window: a dashboard of its own on a port of this computer, in a
// browser that the agent's tools do not reach. Needs a Chromium; without one it says so.
import { model, home, start, until, socket, ok, done, sleep, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import net from 'node:net'
const MP = PORT + 3, TOKEN = 'test-token-0123456789'
const m = await model(MP), h = home('plugpage', MP, 'tools:\n  tool_search: off\nplugins:\n  enabled: [mine, plain]\n')
const put = (f, t) => { const p = path.join(h.dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t) }
put('plugins/mine/plugin.yaml', 'name: mine\nversion: 1.0\ndescription: Mine\n'); put('plugins/mine/dashboard/manifest.json', JSON.stringify({ name: 'mine', label: 'My page', tab: { path: '/mine' }, entry: 'index.js' })); put('plugins/mine/desktop/plugin.js', 'export default {}')
put('plugins/mine/dashboard/index.js', `(() => { const { React } = window.__HERMES_PLUGIN_SDK__, e = React.createElement; window.__HERMES_PLUGINS__.register('mine', () => { const [n, set] = React.useState(0); React.useEffect(() => { document.title = 'mine ' + n + ' ' + [...document.querySelectorAll('#side,main>header')].filter(x => x.offsetWidth).length }, [n]); return e('button', { style: { position: 'fixed', top: 0, left: 0, width: 300, height: 80 }, onClick: () => set(n + 1) }, 'Press') }) })()`)
put('plugins/plain/plugin.yaml', 'name: plain\nversion: 1.0\ndescription: No page\n'); put('plugins/off/plugin.yaml', 'name: off\nversion: 1.0\n'); put('plugins/off/dashboard/manifest.json', '{"name":"off","entry":"index.js"}'); put('desktop-plugins/clock/plugin.js', 'export const x = 1'); put('secret.js', 'no'); fs.mkdirSync(path.join(h.dir, 'desktop-plugins/bad')); fs.symlinkSync(path.join(h.dir, 'secret.js'), path.join(h.dir, 'desktop-plugins/bad/plugin.js'))
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, TMPDIR: process.env.TMPDIR || '' })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')
const call = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }
const get = async p => { const r = await fetch(`http://127.0.0.1:${line[1]}${p}`, { headers: { 'x-hermes-session-token': TOKEN } }); return { s: r.status, j: await r.json() } }
const at = { w: 800, h: 600, scale: 1, of: 'plugin' }; let url = ''
const title = t => until(async () => { const f = await call('page.frame', { ...at, after: 0 }); url = f.url || url; return f.title === t }, 15000)

let l = (await call('plugins.manage', { action: 'list' })).plugins; const row = n => l?.find(p => p.name === n)
ok('the list says which has a page', row('mine')?.has_page === true && row('mine').has_desktop_half === true && row('plain').has_page === false && row('off').has_page === true, l)
ok('no page', !!(await call('page.plugin', { name: 'plain' })).error && !!(await call('page.plugin', { name: 'nope' })).error && !!(await call('page.plugin', { name: '../x' })).error); ok('not when it is off', /switched off/.test((await call('page.plugin', { name: 'off' })).error || ''))
let o = await call('page.plugin', { name: 'mine' })
if (/No Chromium/.test(o.error || '')) { console.log('skipped: no Chromium on this machine'); s.kill(); process.exit(0) }
ok('it opens', o.ok === true, o); ok('alone, without the rest of the dashboard', await title('mine 0 0'), await call('page.frame', { ...at, after: 0 }).then(f => ({ ...f, data: 0 })))
await call('page.input', { of: 'plugin', events: [{ t: 'move', x: 100, y: 40, b: 'none' }, { t: 'down', x: 100, y: 40 }, { t: 'up', x: 100, y: 40 }] }); ok('a click arrives', await title('mine 1 0'))
ok('the address holds no code', /^http:\/\/127\.0\.0\.1:\d+\/$/.test(url), url); const port = +new URL(url).port
ok('the port gives nothing without its token', (await fetch(`http://127.0.0.1:${port}/api/config`)).status === 401 && (await fetch(`http://127.0.0.1:${port}/api/config`, { headers: { 'x-hermes-session-token': TOKEN } })).status === 401)
// The agent sees no page, and the page of the person is another one
const sid = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id, from = c.events.length
await c.call('prompt.submit', { session_id: sid, text: `{{${JSON.stringify({ steps: [[['drive_preview', { action: 'elements' }]], [['desktop_preview', { action: 'read' }]]], final: 'done' }).slice(1, -1)}}}` }); await c.turn(sid, from)
const r = c.events.slice(from).filter(e => e.type === 'tool.complete').map(e => JSON.stringify(e.payload.result)); ok('the agent does not reach it', r.length === 2 && r.every(x => x.includes('No preview page') && !x.includes('Press')), r)
ok('the other page is none', (await call('page.frame', { ...at, of: undefined, after: 0 })).gone === true)
o = await call('page.plugin', { name: 'mine' }); ok('opened again', o.ok && await title('mine 0 0'), o); ok('on a new port', +new URL(url).port !== port, url)
const shut = p => new Promise(y => { const k = net.connect(p, '127.0.0.1'); k.on('connect', () => { k.destroy(); y(false) }); k.on('error', () => y(true)) }); ok('the old one is shut', await shut(port))
const last = +new URL(url).port; await call('page.close', { of: 'plugin' }); ok('closed: no page, no port', (await call('page.frame', at)).gone === true && await until(() => shut(last)))
// Plugins of the window of Hermes's app are listed, and nothing of them runs
o = await get('/api/desktop-plugins'); ok('plugins of the window', o.j.plugins?.map(p => p.id).sort().join() === 'bad,clock,mine' && o.j.plugins.every(p => p.runs === false), o)
ok('their text', (await get('/api/desktop-plugins/clock')).j.code === 'export const x = 1' && (await get('/api/desktop-plugins/root')).j.root.endsWith('desktop-plugins')); ok('no other file', (await get('/api/desktop-plugins/bad')).s === 404 && (await get('/api/desktop-plugins/..%2Fx')).s >= 400)
s.kill(); await s.gone; ok('no browser is left', fs.readdirSync(path.join(h.dir, 'browser')).filter(x => x.endsWith('.json')).length === 0); fs.rmSync(h.dir, { recursive: true, force: true }); done()
