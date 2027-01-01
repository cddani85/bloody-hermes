// The dashboard's page in a real browser. Needs playwright: NODE_PATH=... node tests/server/page.mjs [folder for pictures]
import { model, home, start, until, ok, done, sleep, PORT } from './lib.mjs'
import { createRequire } from 'node:module'; import fs from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const MP = PORT + 41, shots = process.argv[2], m = await model(MP), h = home('page', MP), plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
const s = start(h, ['dashboard', '--no-open', '--port', '0'])
const url = (await until(() => /(http:\/\/127\S+launch=\S+)/.exec(s.out)))?.[1]; if (!url) { console.log(s.out, s.err); process.exit(1) }
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 800 } }), bad = []
p.on('console', x => x.type() === 'error' && bad.push(x.text())); p.on('pageerror', e => bad.push(e.message)); p.on('dialog', d => d.accept(d.type() === 'prompt' ? 'New name' : undefined))
const pic = async n => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }) }, has = t => p.getByText(t).first().waitFor({ timeout: 5000 }).then(() => true, () => false)
await p.goto(url); ok('connects', await has('connected')); ok('code leaves the address', !p.url().includes('launch'))
const say = async t => { await p.fill('#text', t); await p.press('#text', 'Enter') }
await say('<img src=x onerror=alert(1)> ' + plan({ steps: [[['terminal', { command: 'echo hey' }]]], final: 'Here:\n```js\nlet a = 1\n```\n<b>not bold</b>', think: 'let me see' }))
ok('answer', await has('<b>not bold</b>')); ok('code box', await p.locator('#log .assistant pre', { hasText: 'let a = 1' }).waitFor({ timeout: 3000 }).then(() => 1, () => 0)); ok('no markup from text', await p.locator('#log img, #log b').count() === 0); ok('tool box', await has('terminal: echo hey'))
fs.writeFileSync(h.work + '/k.txt', 'x'); await say('remove it ' + plan({ steps: [[['terminal', { command: 'rm -rf k.txt' }]]], final: 'removed it' })); await p.getByRole('button', { name: 'Allow once' }).waitFor(); await pic('ask')
await p.getByRole('button', { name: 'Allow once' }).click(); ok('approved', await p.locator('#log .assistant', { hasText: 'removed it' }).waitFor({ timeout: 5000 }).then(() => 1, () => 0) && !fs.existsSync(h.work + '/k.txt')); ok('card goes', await p.locator('.ask').count() === 0)
await p.fill('#text', plan({ final: 'w '.repeat(200), wait: 30 })); await p.click('#say button.main'); await p.locator('#stop').waitFor(); await p.click('#stop'); ok('stop', await has('Stopped.'))
await say('/status'); ok('slash', await p.locator('#log details', { hasText: '/status' }).count() > 0 || await has('/status'))
await p.setInputFiles('#file', { name: 'dot.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await p.getByText('dot.png').waitFor(); await say('see ' + plan({ final: 'I see it' })); ok('picture', await p.locator('#log .assistant', { hasText: 'I see it' }).waitFor({ timeout: 5000 }).then(() => 1, () => 0))
await pic('chat'); await p.reload(); ok('comes back to the chat', await has('I see it') && await has('removed it'))
for (const t of ['Sessions', 'Settings', 'Keys', 'Cron', 'Skills', 'Logs']) { await p.locator('#tabs').getByRole('button', { name: t }).click(); await sleep(250); ok('page ' + t, (await p.locator('#body').innerText()).length > 5, await p.locator('#body').innerText()); await pic(t) }
await p.locator('#tabs').getByRole('button', { name: 'Keys' }).click(); await p.getByLabel('TAVILY_API_KEY').fill('tv-abcdefghijklmnop'); await p.locator('tr', { hasText: 'TAVILY_API_KEY' }).getByRole('button', { name: 'Save' }).click(); ok('key saved', await has('Saved') && fs.readFileSync(h.dir + '/.env', 'utf8').includes('tv-abc'))
await p.locator('#tabs').getByRole('button', { name: 'Settings' }).click(); await p.getByLabel('agent.max_turns').fill('33'); await p.getByLabel('agent.max_turns').press('Tab'); ok('setting saved', await until(() => /max_turns: 33/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8'))) && fs.readFileSync(h.dir + '/config.yaml', 'utf8').includes('upstream-secret'))
await p.locator('#tabs').getByRole('button', { name: 'Sessions' }).click(); await p.getByRole('button', { name: 'Rename' }).first().click(); ok('rename', await has('New name')); await p.locator('#body').getByRole('button', { name: 'Delete' }).first().click(); ok('delete', await has('Nothing here yet.'))
await p.setViewportSize({ width: 390, height: 800 }); await p.click('#menu2'); await p.locator('#tabs').getByRole('button', { name: 'Chat' }).click(); ok('fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await pic('phone')
const q = await (await b.newContext()).newPage(); await q.goto(url); ok('the link works once', await q.getByText('used already').waitFor({ timeout: 3000 }).then(() => 1, () => 0))
ok('no errors on the page', bad.filter(x => !/501|Not Implemented/.test(x)).length === 0, bad); if (s.err.trim()) console.log(s.err.slice(0, 800))
await b.close(); s.kill(); await s.gone; m.close(); m.closeAllConnections(); done()
