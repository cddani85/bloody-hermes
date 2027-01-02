// The dashboard's further pages in a real browser: NODE_PATH=... node tests/server/pages.mjs [folder for pictures]
import { model, home, start, until, ok, done, sleep, PORT } from './lib.mjs'
import { createRequire } from 'node:module'; import fs from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const MP = PORT + 41, shots = process.argv[2], m = await model(MP), h = home('pages', MP), plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
fs.mkdirSync(h.dir + '/skills/tidy', { recursive: true }); fs.writeFileSync(h.dir + '/skills/tidy/SKILL.md', '---\nname: tidy\ndescription: Keeps things tidy\n---\nDo it.\n')
fs.mkdirSync(h.dir + '/plugins/demo', { recursive: true }); fs.writeFileSync(h.dir + '/plugins/demo/plugin.yaml', 'name: demo\nversion: 1.0.0\ndescription: A plugin for this check\n'); fs.writeFileSync(h.dir + '/plugins/demo/__init__.py', 'def register(ctx):\n    pass\n')
fs.writeFileSync(h.work + '/notes.txt', 'first line\n'); fs.writeFileSync(h.work + '/a <b>.txt', 'x')
await start(h, ['-z', 'hello ' + plan({ steps: [[['terminal', { command: 'echo hi' }]]], final: 'yes' })]).gone
const s = start(h, ['dashboard', '--no-open', '--port', '0'])
const url = (await until(() => /(http:\/\/127\S+launch=\S+)/.exec(s.out)))?.[1]; if (!url) { console.log(s.out, s.err); process.exit(1) }
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), p = await b.newPage({ viewport: { width: 1200, height: 800 } }), bad = []; let answer
p.on('console', x => x.type() === 'error' && bad.push(x.text())); p.on('pageerror', e => bad.push(e.message)); p.on('dialog', d => d.accept(d.type() === 'prompt' ? answer : undefined))
const rd = (f, e) => { try { return fs.readFileSync(f, e) } catch { return '' } }
const pic = async n => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }) }, B = p.locator('#body'), text = () => B.innerText()
const sees = async (t, ms = 8000) => !!await until(async () => t instanceof RegExp ? t.test(await text()) : (await text()).includes(t), ms)
const tab = async n => { await p.locator('#tabs').getByRole('button', { name: n, exact: true }).click(); await sleep(350) }, unfold = async t => B.locator('summary', { hasText: t }).first().click(), press = async (row, name) => B.locator('tr', { hasText: row }).getByRole('button', { name, exact: true }).first().click()
const fill = async v => { for (const k in v) await p.locator(`#body [id="f-${k}"]:visible`).fill(v[k]) }, go = async n => p.locator('#body form:visible').getByRole('button', { name: n, exact: true }).click()
if (process.env.APPJS) await p.route('**/app.js', r => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.APPJS, 'utf8') })) // to try a change without a build
await p.goto(url); await p.getByText('connected').waitFor(); await p.locator('#tabs summary').click()
for (const n of ['Sessions', 'Files', 'Skills', 'Cron', 'Channels', 'Analytics', 'Models', 'Pairing', 'Webhooks', 'MCP', 'Plugins', 'Profiles', 'System', 'Achievements']) { await tab(n); await sleep(500); const t = await text(); ok('page ' + n, t.length > 20 && !/undefined|\[object|NaN/.test(t), t.slice(0, 500)); await pic(n) }
// Files
await tab('Files'); ok('the folder is listed', await sees('a <b>.txt')); await B.getByRole('button', { name: 'notes.txt' }).click(); await B.locator('textarea').fill('second line\n'); await B.getByRole('button', { name: 'Save', exact: true }).click(); ok('a file is changed', await until(() => rd(h.work + '/notes.txt', 'utf8') === 'second line\n'))
answer = 'renamed.txt'; await press('notes.txt', 'Rename'); ok('renamed', await until(() => fs.existsSync(h.work + '/renamed.txt'))); await sleep(200); await press('a <b>.txt', 'Delete'); ok('deleted', await until(() => !fs.existsSync(h.work + '/a <b>.txt')))
answer = 'box'; await B.getByRole('button', { name: 'New folder' }).click(); ok('a folder', await until(() => fs.existsSync(h.work + '/box')))
const [fc] = await Promise.all([p.waitForEvent('filechooser'), B.getByRole('button', { name: 'Upload' }).click()]); await fc.setFiles({ name: 'up.txt', mimeType: 'text/plain', buffer: Buffer.from('sent') }); ok('uploaded', await until(() => fs.existsSync(h.work + '/up.txt') && rd(h.work + '/up.txt', 'utf8') === 'sent'))
await sleep(300); const [dl] = await Promise.all([p.waitForEvent('download'), press('up.txt', 'Download')]); ok('downloaded', fs.readFileSync(await dl.path(), 'utf8') === 'sent')
// Skills
await tab('Skills'); await B.getByLabel('Use tidy').uncheck(); ok('a skill is turned off', await until(() => /tidy/.test(rd(h.dir + '/config.yaml', 'utf8')))); await press('tidy', 'Open'); ok('its text', await until(async () => (await B.locator('textarea:visible').last().inputValue()).includes('Do it.')))
// Cron
await tab('Cron'); await unfold('New job'); await fill({ name: 'daily', prompt: 'look around', schedule: 'every 2h' }); await go('Create'); ok('a job', await sees('every 120m') || await sees('every 2h'), await text()); await press('daily', 'Pause'); ok('paused', await sees('paused')); await press('daily', 'Resume'); await sleep(400); await press('daily', 'Edit'); await p.locator('#body [id="f-prompt"]:visible').fill('look twice'); await go('Save'); ok('edited', await sees('look twice')); await press('daily', 'Delete'); ok('deleted job', await until(async () => !(await text()).includes('look twice')))
await sleep(600); await unfold('Ready-made'); await pic('bp'); await unfold('Morning briefing'); await pic('blueprint'); await p.locator('#body details details[open] form').getByRole('button', { name: 'Create' }).first().click(); ok('a ready-made job', await sees('Morning briefing'))
// Chat apps, webhooks, MCP
await tab('Channels'); await unfold('Telegram'); await B.locator('[id="f-TELEGRAM_BOT_TOKEN"]').fill('123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi'); await p.locator('#body [id="f-enabled"]:visible').check(); await go('Save'); ok('a chat app', await until(() => rd(h.dir + '/.env', 'utf8').includes('123456:ABC')) && !(await text()).includes('ABCDEFGHIJ')); await pic('channels-set')
await tab('Webhooks'); await B.getByRole('button', { name: 'Turn on' }).first().click(); await sleep(500); await unfold('New webhook'); await fill({ name: 'deploy', prompt: 'Look at {ref}' }); await go('Create'); ok('a webhook with its secret', await sees('Secret, shown this once')); await pic('wh'); await tab('Webhooks'); ok('which is not shown again', await sees('deploy') && !(await text()).includes('Secret')); await press('deploy', 'Delete')
await tab('MCP'); await unfold('Add a server'); await fill({ name: 'none', command: 'false "a b"' }); await go('Add'); ok('a server', await sees('false a b'), await text()); await press('none', 'Test'); ok('its test says why', await sees('it does not work')); await press('none', 'Delete')
// Plugins, profiles
await tab('Plugins'); ok('the plugin', await sees('demo 1.0.0')); await press('demo', 'Turn on'); ok('is turned on', await sees('Turn off'), await text())
await tab('Profiles'); await unfold('New profile'); await fill({ name: 'research', description: 'finds things out', soul: 'You are curious.' }); await go('Create'); ok('a profile', await sees('finds things out') && rd(h.dir + '/profiles/research/SOUL.md', 'utf8').includes('curious')); answer = 'research'; await press('research', 'Delete'); ok('goes again', await until(() => !fs.existsSync(h.dir + '/profiles/research')))
// Models, system, badges
await tab('Models'); await B.getByLabel('The usual model').selectOption({ label: 'custom: mock-b' }); ok('a model', await until(() => /default: mock-b/.test(rd(h.dir + '/config.yaml', 'utf8'))))
await tab('System'); await B.getByRole('button', { name: 'Report without secrets' }).click(); ok('a report', await sees('a Blood port of Hermes Agent')); ok('without the key', !(await text()).includes('upstream-secret')); await pic('report'); await B.getByRole('button', { name: 'Back up' }).click(); ok('a backup', await sees(/hermes-backup-.*zip/, 20000), (await text()).slice(-500))
await tab('Achievements'); ok('badges', await sees(/\d+ of 60 earned/)); await sleep(1800); await pic('badges')
// Sessions from a file
fs.writeFileSync(h.work + '/in.jsonl', JSON.stringify({ id: 'from-elsewhere', title: 'Brought along', model: 'x', messages: [{ role: 'user', content: 'old question' }, { role: 'assistant', content: 'old answer' }] }) + '\n')
await tab('Sessions'); const [f2] = await Promise.all([p.waitForEvent('filechooser'), B.getByRole('button', { name: 'Add from a file' }).click()]); await f2.setFiles(h.work + '/in.jsonl'); ok('a session from a file', await sees('Brought along')); const [d2] = await Promise.all([p.waitForEvent('download'), B.getByRole('button', { name: 'Save all to a file' }).click()]); ok('all to a file', fs.readFileSync(await d2.path(), 'utf8').includes('old answer'))
await p.setViewportSize({ width: 390, height: 800 }); for (const n of ['Files', 'Cron', 'System', 'Achievements']) { await p.click('#menu2'); await tab(n); await sleep(300); ok(n + ' fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) } await pic('phone')
ok('no errors on the page', bad.length === 0, bad); if (s.err.trim()) console.log(s.err.slice(0, 800))
await b.close(); s.kill(); await s.gone; m.close(); m.closeAllConnections(); done()
