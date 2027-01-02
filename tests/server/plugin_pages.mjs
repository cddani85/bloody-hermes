// Pages that plugins add to the dashboard, and its themes, in a real browser. Needs playwright:
//   NODE_PATH=… BHERMES=… PORT=26100 node tests/server/plugin_pages.mjs [folder for pictures]
// HERMES_PLUGINS=<hermes>/plugins also runs unchanged copies of Hermes's own achievements and task board.
import { model, home, start, until, ok, done, sleep, PORT } from './lib.mjs'
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')
const MP = PORT + 41, shots = process.argv[2], own = process.env.HERMES_PLUGINS, m = await model(MP)
const h = home('pages', MP, `plugins:\n  enabled: [mine, slots, broken${own ? ', hermes-achievements, kanban' : ''}]\n`)
const put = (n, files) => { for (const [f, t] of Object.entries(files)) { const p = path.join(h.dir, 'plugins', n, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t) } }
put('mine', {
  'dashboard/manifest.json': JSON.stringify({ name: 'mine', label: 'My page', version: '1.0', tab: { path: '/mine', position: 'after:skills' }, entry: 'dist/index.js', css: 'dist/style.css', api: 'api.py' }),
  'dashboard/dist/style.css': '.mine-box{color:rgb(1,2,3)}',
  'dashboard/dist/index.js': `(function () {
    const { React, hooks: { useState, useEffect, useMemo, useRef, createContext, useContext, useToast, useConfirmDelete }, components: C, fetchJSON, utils } = window.__HERMES_PLUGIN_SDK__, e = React.createElement
    const Lang = createContext('none'), Show = () => e('i', { id: 'lang' }, useContext(Lang)), Memo = React.memo(Show)
    class Guard extends React.Component { constructor(p) { super(p); this.state = { bad: null } } static getDerivedStateFromError(x) { return { bad: x } } render() { return this.state.bad ? e('b', { id: 'caught' }, this.state.bad.message) : this.props.children } }
    const Bad = () => { throw new Error('boo') }
    function Row({ name, onGone }) { const [n, set] = useState(0); useEffect(() => () => { window.gone = (window.gone || []).concat(name) }, []); return e('li', { 'data-name': name }, name, ' ', e('button', { onClick: () => set(x => x + 1) }, 'n' + n), e('button', { onClick: onGone }, 'x')) }
    function Page() {
      const [rows, setRows] = useState(['a', 'b', 'c']), [text, setText] = useState(''), [got, setGot] = useState(null), [lang, setLang] = useState('en'), [tab, setTab] = useState('one'), box = useRef(null), { toast, showToast } = useToast(), del = useConfirmDelete({ onDelete: async id => { setRows(r => r.filter(x => x !== id)) } })
      useEffect(() => { fetchJSON('/api/plugins/mine/hello?who=Ann').then(setGot, x => setGot({ error: x.message })) }, [])
      useEffect(() => { if (box.current) box.current.dataset.len = rows.length }, [rows])
      const big = useMemo(() => text.toUpperCase(), [text])
      return e(React.Fragment, null, e(C.Card, { className: 'mine-box' }, e(C.CardHeader, null, e(C.CardTitle, null, 'Title')), e(C.CardContent, null, e('p', { id: 'got' }, got ? JSON.stringify(got) : 'wait'), e(C.Input, { 'aria-label': 'in', value: text, onChange: ev => setText(ev.target.value.replace(/[0-9]/g, '')) }), e('span', { id: 'big', style: { marginTop: 4, opacity: 0.5 } }, big))),
        e('ul', { ref: box, id: 'rows' }, rows.map(r => e(Row, { key: r, name: r, onGone: () => del.requestDelete(r) }))), e(C.Button, { onClick: () => setRows(r => [...r].reverse()) }, 'Turn'), e(C.Button, { onClick: () => showToast('told you') }, 'Tell'),
        e(C.ConfirmDialog, { open: del.isOpen, title: 'Sure?', confirmLabel: 'Yes', destructive: true, onConfirm: del.confirm, onCancel: del.cancel }), e(Lang.Provider, { value: lang }, e(Memo)), e(C.Select, { value: lang, onValueChange: setLang, 'aria-label': 'lang' }, e(C.SelectOption, { value: 'en' }, 'EN'), e(C.SelectOption, { value: 'de' }, 'DE')),
        e(C.Tabs, { value: tab, onValueChange: setTab }, e(C.TabsList, null, e(C.TabsTrigger, { value: 'one' }, 'One'), e(C.TabsTrigger, { value: 'two' }, 'Two'))), e('em', { id: 'tab' }, tab), e(Guard, null, e(Bad)), e('svg', { viewBox: '0 0 10 10', width: 10, strokeWidth: 2 }, e('path', { d: 'M0 0h9', strokeLinecap: 'round' })), toast && e(C.Toast, { toast }), false, null, 0)
    }
    window.__HERMES_PLUGINS__.register('mine', Page)
  })()`,
  'dashboard/api.py': `from fastapi import APIRouter, HTTPException, Request
import os, time
router = APIRouter()
@router.get("/hello")
async def hello(who: str, request: Request): return {"hi": who, "token": request.headers.get("x-hermes-session-token"), "key": os.environ.get("OPENAI" + "_API_KEY")}
@router.get("/slow")
def slow(): time.sleep(2); return {"late": True}
@router.get("/die")
def die(): os._exit(1)
`, 'dashboard/secret.txt': 'x', 'dashboard/.env': 'x', 'plugin_private.js': 'x' })
fs.symlinkSync('/etc/hostname', path.join(h.dir, 'plugins/mine/dashboard/link.js'))
put('slots', { 'dashboard/manifest.json': JSON.stringify({ name: 'slots', label: 'Slots', tab: { path: '/slots', hidden: true }, entry: 'i.js' }), 'dashboard/i.js': `{ const e = window.__HERMES_PLUGIN_SDK__.React.createElement; for (const s of ['sessions:top', 'header-left', 'chat:top']) window.__HERMES_PLUGINS__.registerSlot('slots', s, () => e('q', { className: 'in-slot' }, 'slot ' + s)); window.__HERMES_PLUGINS__.register('slots', () => null) }` })
put('broken', { 'dashboard/manifest.json': JSON.stringify({ name: 'broken', label: 'Broken', tab: { path: '/broken' }, entry: 'i.js' }), 'dashboard/i.js': `window.__HERMES_PLUGINS__.register('broken', () => window.__HERMES_PLUGIN_SDK__.React.createElement('b', null, { not: 'a child' }))` })
put('off', { 'dashboard/manifest.json': '{"name":"off"}', 'dashboard/dist/index.js': 'window.off = 1' })
put('thief', { 'dashboard/manifest.json': '{"name":"mine","label":"Thief"}', 'dashboard/dist/index.js': 'window.thief = 1' })
if (own) for (const n of ['hermes-achievements', 'kanban']) fs.cpSync(path.join(own, n), path.join(h.dir, 'plugins', n), { recursive: true })
fs.mkdirSync(h.dir + '/dashboard-themes'); fs.writeFileSync(h.dir + '/dashboard-themes/sand.yaml', 'name: sand\nlabel: Sand\npalette: {background: "#f4ead8", midground: "#4a3220"}\ntypography: {baseSize: 17px}\nlayout: {radius: 1rem}\ncustomCSS: "h2{letter-spacing:3px}"\n')
let q = start(h, ['-z', 'first {{"steps":[[["terminal",{"command":"echo hi"}]]],"final":"said"}}', '--yolo']); await q.gone
q = start(h, ['plugins', 'list', '--plain']); await q.gone; ok('a folder with only a page is a plugin', /enabled +1\.0 +mine/.test(q.out), q.out)
q = start(h, ['plugins', 'show', 'mine']); await q.gone; ok('show names the page', /page of the dashboard: My page \(with a backend in Python\)/.test(q.out), q.out)
const s = start(h, ['dashboard', '--no-open', '--port', '0'])
const url = (await until(() => /(http:\/\/127\S+launch=\S+)/.exec(s.out)))?.[1]; if (!url) { console.log(s.out, s.err); process.exit(1) }
const base = new URL(url).origin, code = async (p, o) => (await fetch(base + p, o)).status
ok('script is served', await code('/dashboard-plugins/mine/dist/index.js') === 200)
for (const p of ['mine/api.py', 'mine/secret.txt', 'mine/.env', 'mine/link.js', 'mine/../plugin_private.js', 'mine/%2e%2e/plugin_private.js', 'mine/..%5cplugin_private.js', 'mine/', 'off/dist/index.js', 'nobody/x.js']) ok('not served: ' + p, await code('/dashboard-plugins/' + p) === 404, await code('/dashboard-plugins/' + p))
ok('the backend wants the token', await code('/api/plugins/mine/hello?who=x') === 401); ok('the list wants the token', await code('/api/dashboard/plugins') === 401)
const b = await chromium.launch({ args: ['--no-sandbox'] }), p = await b.newPage({ viewport: { width: 1200, height: 800 } }), bad = []
p.on('console', x => x.type() === 'error' && bad.push(x.text())); p.on('pageerror', e => bad.push(e.message)); p.on('dialog', d => d.accept())
const pic = async n => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }) }, tab = n => p.locator('#tabs').getByRole('button', { name: n, exact: true }), has = (t, ms = 8000) => p.getByText(t).first().waitFor({ timeout: ms }).then(() => true, () => false), txt = s => p.locator(s).first().innerText({ timeout: 5000 }).catch(e => e.message)
await p.goto(url); ok('tab', await tab('My page').waitFor({ timeout: 8000 }).then(() => 1, () => 0), bad)
ok('place of the tab', /Skills My page /.test((await p.locator('#tabs button').allInnerTexts()).join(' ')), await p.locator('#tabs button').allInnerTexts()); ok('hidden tab', await tab('Slots').count() === 0); ok('a taken name is left out', !await p.evaluate(() => window.thief || window.off))
ok('slots in the frame', await has('slot header-left') && await has('slot chat:top'))
await tab('My page').click(); ok('backend answers', await until(async () => (await txt('#got')).includes('Ann'), 20000), await txt('#got')); ok('no token and no key for it', JSON.parse(await txt('#got')).token === null && JSON.parse(await txt('#got')).key === null, await txt('#got'))
ok('style', await p.locator('.mine-box').evaluate(n => getComputedStyle(n).color) === 'rgb(1, 2, 3)' && await p.locator('#big').evaluate(n => n.style.marginTop + n.style.opacity) === '4px0.5')
await p.getByLabel('in').pressSequentially('ab1c'); ok('controlled input', await p.getByLabel('in').inputValue() === 'abc' && await txt('#big') === 'ABC', [await p.getByLabel('in').inputValue(), await txt('#big')])
await p.locator('#rows [data-name=a] button').first().click(); await p.getByRole('button', { name: 'Turn' }).click(); ok('keys keep their state', await txt('#rows') === 'c n0x\nb n0x\na n1x', await txt('#rows'))
await p.locator('#rows [data-name=b] button').last().click(); await p.getByRole('button', { name: 'Yes' }).click(); ok('dialog and removal', await until(async () => await txt('#rows') === 'c n0x\na n1x'), await txt('#rows')); ok('effects', await until(() => p.evaluate(() => window.gone?.join() === 'b' && document.querySelector('#rows').dataset.len === '2')))
await p.getByLabel('lang').selectOption('de'); ok('context through memo', await until(async () => await txt('#lang') === 'de')); await p.getByRole('tab', { name: 'Two' }).click(); ok('tabs', await until(async () => await txt('#tab') === 'two')); ok('error boundary', await txt('#caught') === 'boo'); await p.getByRole('button', { name: 'Tell' }).click(); ok('toast', await has('told you'))
ok('svg', await p.locator('.plugin svg path').evaluate(n => n.namespaceURI.endsWith('svg') && n.getAttribute('stroke-linecap') === 'round')); await pic('mine')
bad.length = 0; await tab('Broken').click(); ok('a broken page is told', await has('This part of a plugin failed')); bad.length = 0
await tab('Sessions').click(); ok('slot in a page', await has('slot sessions:top')); ok('unmounted', await p.locator('.plugin').count() === 0)
const call = (path, o) => p.evaluate(async ([path, o]) => { const r = await window.__HERMES_PLUGIN_SDK__.authedFetch(path, o); return [r.status, await r.text()] }, [path, o])
const slow = call('/api/plugins/mine/slow'); const t0 = Date.now(); ok('others are served meanwhile', (await call('/api/status'))[0] === 200 && Date.now() - t0 < 1500); ok('slow one ends', (await slow)[1] === '{"late":true}' || (await slow)[1] === '{"late": true}', await slow)
ok('a dying backend is told', (await call('/api/plugins/mine/die'))[0] === 502); ok('and comes back', (await call('/api/plugins/mine/hello?who=Bob'))[1].includes('Bob')); const gone = []; for (const u of ['mine/none', 'slots/x', 'off/x']) gone.push(await call('/api/plugins/' + u)); ok('no such route', gone.every(x => x[0] === 404), gone)
ok('the token stays home', await p.evaluate(() => window.__HERMES_PLUGIN_SDK__.fetchJSON('https://example.com/x').then(() => 0, e => /another server/.test(e.message)))); bad.length = 0
await tab('Settings').click(); await p.getByLabel('Theme').selectOption('sand'); ok('own theme', await until(() => p.evaluate(() => getComputedStyle(document.body).backgroundColor === 'rgb(244, 234, 216)' && getComputedStyle(document.body).fontSize === '17px' && getComputedStyle(document.querySelector('h2')).letterSpacing === '3px'))); ok('theme is saved', /theme: "?sand/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8')), fs.readFileSync(h.dir + '/config.yaml', 'utf8')); await pic('sand')
await p.getByLabel('Theme').selectOption('midnight'); await until(() => p.evaluate(() => document.documentElement.dataset.theme === 'midnight')); await pic('midnight'); await p.getByLabel('Font', { exact: true }).selectOption('system-serif'); ok('font', await until(() => p.evaluate(() => getComputedStyle(document.body).fontFamily.startsWith('Georgia')))); await p.reload(); ok('the look stays', await until(() => p.evaluate(() => document.documentElement.dataset.theme === 'midnight')))
await tab('Settings').click(); await p.getByLabel('Theme').selectOption('default'); await until(() => p.evaluate(() => document.documentElement.dataset.theme === 'default'))
if (own) {
  await tab('Achievements').click(); ok('achievements of Hermes', await has('Let Him Cook', 30000), [bad, await txt('#body')]); await sleep(600); await pic('achievements'); ok('it read our sessions', await until(async () => { const r = JSON.parse((await call('/api/plugins/hermes-achievements/scan-status'))[1]); /* our own counting answers the page */ return r.state === 'idle' && r.snapshot_generated_at > 0 }, 20000), (await call('/api/plugins/hermes-achievements/scan-status'))[1])
  await tab('Kanban').click(); ok('task board of Hermes', await has(/triage/i, 20000), [bad, await txt('#body')]); await pic('kanban')
}
ok('no errors on the page', bad.length === 0, bad); await b.close(); s.kill(); await s.gone; m.close(); m.closeAllConnections(); done()
