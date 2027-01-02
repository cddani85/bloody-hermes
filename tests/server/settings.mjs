// The settings of the desktop app against a real `bhermes serve`: every kind of setting is changed in
// the window, then looked for in the files of the server.
//   BHERMES=… PORT=18970 [OUT=folder for pictures] [ONLY=name] node tests/server/settings.mjs
import fs from 'node:fs'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { PORT, BIN, ok, done, model, home, WIN, EXE } from './lib.mjs'
const APP = process.env.DESKTOP || fileURLToPath(new URL('../../desktop/bhermes-desktop', import.meta.url))
await model(PORT)
const h = home('settings', PORT), out = process.env.OUT || fs.mkdtempSync(path.join(h.dir, 'out-'))
const bin = path.join(h.dir, 'bin'); fs.mkdirSync(bin); for (const x of ['xdg-open', 'open', 'notify-send']) fs.writeFileSync(path.join(bin, x), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
const desk = path.join(h.dir, 'desktop.json'); fs.writeFileSync(desk, JSON.stringify({ cwd: h.work }))
const cfg = () => fs.readFileSync(path.join(h.dir, 'config.yaml'), 'utf8'), env = () => { try { return fs.readFileSync(path.join(h.dir, '.env'), 'utf8') } catch { return '' } }
// No key or proxy of this machine: nothing here may look set up by chance, or reach the outside.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|KEY|SECRET|PROXY|^GIT_/i.test(k)))
async function app(name, route, steps, more = {}) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return false
  const p = spawn(APP, ['--shot', route, path.join(out, name + '.png'), '--size', more.size || '1200x900', ...steps.flatMap(s => ['--do', s.replace('OUT', out)])], { env: { ...ENV, PATH: bin + path.delimiter + process.env.PATH, HOME: h.dir, BHERMES_HOME: more.home || h.dir, BHERMES_BIN: more.bin || BIN, OPENROUTER_BASE_URL: `http://127.0.0.1:${PORT}/v1`, BHERMES_DESKTOP_CONFIG: desk } })
  let err = ''; p.stderr.on('data', d => err += d); const code = await new Promise(r => p.on('exit', r))
  ok(name, code === 0, err); return true
}
const has = (name, re, text = cfg()) => ok(name, re.test(text), text)

if (await app('fields', 'settings/chat', ['until Timezone', 'click Not set', 'type Europe/Berlin', 'wait 1500', 'click Reasoning blocks #2', 'click Interrupts the turn', 'until Waits for the next turn', 'click Waits for the next turn', 'wait 500',
  'go settings/advanced', 'until Command timeout', 'click 180', 'key mod+a', 'type 99', 'wait 1500', 'go settings/workspace', 'until Environment passthrough', 'click None #3', 'type MY_VAR, OTHER_VAR', 'wait 1500', 'shot OUT/workspace.png'])) {
  has('timezone', /timezone: "?Europe\/Berlin/); has('a switch', /show_reasoning: false/); has('a choice', /busy_input_mode: "?queue/); has('a number', /timeout: 99/); has('a list', /env_passthrough:\s*(\[\s*"?MY_VAR"?,\s*"?OTHER_VAR|\n\s*- "?MY_VAR"?\n\s*- "?OTHER_VAR)/)
}
if (await app('bad number', 'settings/advanced', ['until Command timeout', 'click 99', 'key mod+a', 'type soon', 'wait 1500', 'shot OUT/badnumber.png'])) has('words are no number', /timeout: 99/)
if (await app('personality', 'settings/chat', ['until New personality', 'click New personality', 'until System prompt', 'click Save', 'until Enter a name.', 'click e.g. poet', 'type pirate', 'click Describe how', 'type Talk like a pirate: "arr".', 'shot OUT/persona.png', 'click Save', 'gone System prompt', 'until pirate', 'click None', 'until pirate', 'click Pirate', 'wait 500'])) { has('personality kept', /pirate: .*arr/); has('personality chosen', /personality: "?pirate/) }
if (await app('personality gone', 'settings/chat', ['until Delete pirate', 'click Delete pirate', 'until Delete the pirate personality?', 'key enter', 'gone Delete pirate', 'wait 500'])) ok('personality removed', !/pirate/.test(cfg()), cfg())
if (await app('model', 'settings/model', ['until mock-a', 'click Change #1', 'until mock-b', 'shot OUT/route.png', 'click mock-b', 'until New chats will use mock-b', 'click Add fallback', 'until mock-a', 'click mock-a', 'until Remove mock-a', 'click Change #3', 'until Model for this task', 'click mock-a', 'until Set to main', 'click Usual effort', 'until Low', 'click Low', 'wait 500', 'shot OUT/model.png'], { size: '1200x1500' })) {
  has('main model', /default: "?mock-b/); has('fallback', /fallback_providers:[\s\S]*mock-a/); has('auxiliary', /auxiliary:[\s\S]*mock-a/); has('its effort', /reasoning_effort: "?low/)
}
if (await app('model back', 'settings/model', ['until Remove mock-a', 'click Remove mock-a', 'gone Remove mock-a', 'click Reset all to main', 'gone Set to main', 'wait 500', 'click Choose what the picker shows', 'until Show mock-a', 'click Show mock-a', 'until Show all', 'shot OUT/hide.png', 'click Done'], { size: '1200x1500' })) ok('fallback removed', !/fallback_providers:\s*\n?\s*-.*mock-a/.test(cfg()), cfg())
if (await app('moa', 'settings/model', ['until Mixture of Agents', 'scroll 900', 'wait 300', 'click Add preset', 'until Add a preset', 'type duo', 'key enter', 'until Make this the default', 'click Make this the default', 'until This is the default preset', 'click Add reference model', 'until mock-a', 'click mock-a', 'until Reference 2', 'shot OUT/moa.png'], { size: '1200x1500' })) has('moa preset', /default_preset: "?duo/)
if (await app('keys', 'settings/providers/keys', ['until OpenRouter', 'click Add key #2', 'until Paste', 'type sk-or-test-1234567890', 'shot OUT/key.png', 'key enter', 'wait 800', 'shot OUT/key2.png'])) has('key kept', /OPENROUTER_API_KEY=.*sk-or-test/, env())
if (await app('variable', 'settings/keys', ['until Your own', 'click Your own', 'until Add variable', 'click Add variable', 'wait 300', 'type MY_TOKEN', 'key enter', 'wait 300', 'type abc123', 'shot OUT/variable.png', 'key enter', 'until MY_TOKEN saved.'])) has('variable kept', /MY_TOKEN=.*abc123/, env())
if (await app('endpoint', 'settings/providers/endpoints', ['until Add endpoint', 'click Add endpoint', 'until Protocol', 'click My server', 'type Box', 'click http', `type http://127.0.0.1:${PORT}/v1`, 'click Test', 'until It works: 2 models.', 'shot OUT/endpoint.png', 'click Save', 'until The endpoint is saved.', 'wait 300', 'shot OUT/endpoints.png'])) has('endpoint kept', /providers:[\s\S]*Box/)
if (await app('vault', 'settings/logins', ['until Add a login', 'click Add a login', 'until Password', 'click Save', 'until is missing.', 'click Work mail', 'type Mail', 'click https://example.com', 'type https://mail.example.org', 'key tab', 'type ann', 'key tab', 'type s3cret-pass', 'shot OUT/vault.png', 'key enter', 'gone Authenticator key', 'until Mail', 'until ann · https://mail.example.org', 'click Edit', 'until Unchanged', 'click Mail #2', 'wait 200', 'click Save', 'gone Authenticator key', 'click Delete Mail', 'until for good', 'shot OUT/vault2.png', 'key enter', 'until Nothing saved yet'])) ok('the password is in no readable file', !fs.readdirSync(h.dir, { recursive: true }).some(f => { const x = path.join(h.dir, f); try { return fs.statSync(x).isFile() && !f.startsWith('out') && fs.readFileSync(x).includes('s3cret-pass') } catch { return false } }))
await app('look', 'settings/appearance', ['until Theme', 'click Light', 'wait 300', 'click 100%', 'until 125%', 'click 125%', 'wait 400', 'shot OUT/zoom.png', 'click 125%', 'until 100%', 'click 100%', 'click Dark', 'click Status bar #2', 'gone Connected', 'click Status bar #2', 'until Connected', 'go settings/notifications', 'until Turn failed', 'click Turn failed #2', 'click Send a test', 'until Sent.'])
await app('search', 'settings/model', ['until Search settings', 'click Search settings', 'type timeout', 'until Approval timeout', 'until Command timeout', 'shot OUT/search.png', 'key mod+a', 'type zzzz', 'until Nothing found'])
await app('archive', 'chat', ['until New chat', 'type Hello there', 'key enter', 'until plain answer', 'key mod+b', 'key mod+b', 'go settings/sessions', 'until No archived chats', 'go chat', 'over Hello there #2', 'wait 200', 'click Session actions', 'until Archive', 'click Archive', 'wait 400', 'go settings/sessions', 'until Unarchive', 'shot OUT/archived.png', 'click Unarchive', 'until No archived chats', 'until Hello there'])
if (await app('backup', 'settings/backup', ['until Back up', 'click Back up', 'until Done', 'shot OUT/backup.png'])) {
  const zip = fs.readdirSync(h.dir, { recursive: true }).find(f => /backup.*\.zip$/.test(f)); ok('a backup file', !!zip)
  if (zip) { fs.appendFileSync(path.join(h.dir, 'config.yaml'), 'quick_note: later\n')
    if (await app('restore', 'settings/backup', ['until Choose a file', 'click Choose a file', 'until Type a name', 'click Type a name', `type ${path.join(h.dir, zip)}`, 'wait 300', 'key enter', 'wait 400', 'shot OUT/choose.png', 'key enter', 'until Put back this backup?', 'shot OUT/restore.png', 'key enter', 'until The last backup was put back'])) ok('the backup holds again', !/quick_note/.test(cfg()), cfg()) }
}
// Another profile's settings go into its own files.
execFileSync(BIN, ['profile', 'create', 'second'], { env: { ...ENV, HOME: h.dir, BHERMES_HOME: h.dir }, stdio: 'pipe' })
const before = cfg(), beforeEnv = env(), two = path.join(h.dir, 'profiles/second')
if (await app('profile', 'settings/chat', ['until This profile', 'click This profile', 'until second', 'click second', 'until Timezone', 'click Not set', 'type Asia/Tokyo', 'wait 1500', 'go settings/keys', 'until EXA_API_KEY', 'click Add #1', 'until Paste', 'type exa-second-123456', 'key enter', 'until EXA_API_KEY saved.', 'shot OUT/profile.png'])) {
  has('profile: setting', /Asia\/Tokyo/, fs.readFileSync(path.join(two, 'config.yaml'), 'utf8')); has('profile: key', /exa-second/, fs.readFileSync(path.join(two, '.env'), 'utf8')); ok('profile: the main one is untouched', cfg() === before && env() === beforeEnv)
}
// The first start: no provider at all.
const empty = fs.mkdtempSync(path.join(h.dir, 'first-'))
if (await app('first', 'chat', ["until Let's get you set up", 'shot OUT/first.png', 'click Enter a key', 'until Anthropic', 'shot OUT/first-key.png', 'click OpenRouter', 'wait 200', 'type sk-or-first-1234567890', 'key enter', 'until You are ready', 'shot OUT/first-ready.png', 'click Cho', 'until Main model', 'type some/model', 'until Use “some/model”', 'click Use “some/model”', 'until Start chatting', 'click Start chatting', 'gone You are ready'], { home: empty })) has('first: model kept', /some\/model/, fs.readFileSync(path.join(empty, 'config.yaml'), 'utf8'))
// A copy away from its source cannot build itself.
const alone = path.join(h.dir, 'alone' + EXE); fs.copyFileSync(BIN, alone); fs.chmodSync(alone, 0o755)
await app('updates', 'updates', ['until Update from your terminal', 'shot OUT/updates.png'], { bin: alone })
// Updating from a source folder: a clone that is two commits behind, and a compiler that only copies.
const src = path.join(h.dir, 'src'), up = path.join(h.dir, 'upstream'), git = (d, ...a) => execFileSync('git', ['-c', 'user.name=Ann', '-c', 'user.email=ann@example.org', '-c', 'init.defaultBranch=main', ...a], { cwd: d, stdio: 'pipe' })
fs.mkdirSync(up); git(up, 'init'); fs.writeFileSync(path.join(up, 'package.blood'), ''); fs.writeFileSync(path.join(up, '.gitignore'), 'bhermes*\n'); git(up, 'add', '-A'); git(up, 'commit', '-m', 'Begin'); git(h.dir, 'clone', up, src)
for (const m of ['Faster starts', 'A new theme']) git(up, 'commit', '--allow-empty', '-m', m)
fs.copyFileSync(BIN, path.join(src, 'bhermes' + EXE)); fs.chmodSync(path.join(src, 'bhermes' + EXE), 0o755)
// On Windows a program is looked for as `blood.exe`; the shell then takes the script beside it.
const blood = text => { for (const f of WIN ? ['blood', 'blood.exe'] : ['blood']) fs.writeFileSync(path.join(bin, f), `#!/bin/sh\n${text}\n`, { mode: 0o755 }) }
blood('echo no compiler today; exit 3')
if (await app('update fails', 'updates', ['until 2 changes since', 'until A new theme', 'shot OUT/updates1.png', 'click Update now', 'until Update now?', 'key enter', 'until The update did not finish', 'until no compiler today'], { bin: path.join(src, 'bhermes' + EXE) })) ok('the old program stays', fs.existsSync(path.join(src, 'bhermes' + EXE)) && !fs.existsSync(path.join(src, 'bhermes.new' + EXE)))
ok('the source is as it was', /Begin/.test(git(src, 'log', '-1', '--format=%s')))
blood(`cp "${BIN}" "$4"; echo built`)
const was = fs.statSync(path.join(src, 'bhermes' + EXE), { bigint: true }).ino
if (await app('update', 'updates', ['until 2 changes since', 'click Update now', 'until Update now?', 'key enter', 'until Update complete', 'shot OUT/updates2.png', 'click Restart the server', 'wait 1500', 'until Connected', 'go settings/about', 'until Everything'], { bin: path.join(src, 'bhermes' + EXE) })) ok('the new program is in place', fs.statSync(path.join(src, 'bhermes' + EXE), { bigint: true }).ino !== was)
if (!process.env.OUT) fs.rmSync(h.dir, { recursive: true, force: true })
done()
