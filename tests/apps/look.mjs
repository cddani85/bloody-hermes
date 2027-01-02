// Draws the app's screens into pictures, then opens its real window as a double-click does, with only
// what lies beside it, and looks at the screen. The model is the scripted one.
import { model, home, ok, done, sleep, until, base, plain, seen, WIN, EXE, PORT, BIN } from '../server/lib.mjs'
import { print, screen, ps } from './pic.mjs'; import { plan as plan_, servers, codex } from '../server/plan.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const APP = process.env.DESKTOP || fileURLToPath(new URL('../../desktop/bhermes-desktop' + EXE, import.meta.url)), m = await model(PORT)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
async function run(name, h, args, secs = 90, env = {}) {
  const p = spawn(APP, args, { cwd: h.work, env: { ...base(h.dir), BHERMES_HOME: h.dir, BHERMES_BIN: BIN, BHERMES_DESKTOP_CONFIG: h.dir + '/desktop.json', ...env } }); let out = ''
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('error', e => out += e); const t = setTimeout(() => p.kill('SIGKILL'), secs * 1000), code = await new Promise(r => p.on('close', r)); clearTimeout(t)
  console.log(name, 'exit', code, out.slice(-1500)); return code
}
const keep = h => fs.writeFileSync(h.dir + '/desktop.json', JSON.stringify({ cwd: h.work }))
const pics = plain(path.resolve('pics')); fs.mkdirSync(pics, { recursive: true })
async function shot(name, h, route, steps = [], env = {}) {
  const file = `${pics}/${name}.png`, code = await run(name, h, ['--shot', route, file, ...steps.flatMap(x => ['--do', x])], 120, env)
  ok('picture of ' + name, code === 0 && fs.existsSync(file), code); if (fs.existsSync(file) && !process.env.QUIET) print(file, name)
}
const gone = h => { try { fs.rmSync(h.dir, { recursive: true, maxRetries: 5 }) } catch (e) { console.log('left behind:', e.message) } }
// A chat in which the agent writes a file and runs a command
let h = home('look', PORT); keep(h); fs.writeFileSync(h.work + '/old.txt', 'one\n')
await shot('chat', h, 'chat', ['wait 1500', 'type go ' + plan({ steps: [[['write_file', { path: 'new.txt', content: 'made by the agent\n' }]], [['terminal', { command: 'cat new.txt old.txt; uname -s' }]]], final: 'The file is **written** and the command ran.' }), 'key Enter', 'until command ran', 'wait 500'])
ok('the agent wrote the file', fs.existsSync(h.work + '/new.txt') && fs.readFileSync(h.work + '/new.txt', 'utf8') === 'made by the agent\n'); ok('the command ran', /made by the agent\\+none/.test(JSON.stringify(seen.map(x => x.body.messages))), seen.map(x => x.body.messages.at(-1)))
await shot('settings', h, 'settings/appearance', ['wait 1500']); await shot('connections', h, 'connections', ['wait 1500']); gone(h)
// The first start with Codex installed: first not signed in, then the whole way to an answer
h = home('first', PORT); fs.writeFileSync(h.dir + '/config.yaml', 'approvals:\n  mode: manual\n'); keep(h); const srv = servers(PORT + 1), env0 = { ...codex(h, PORT + 1), BHERMES_CODEX_BASE_URL: `http://127.0.0.1:${PORT + 1}` }
const visit = setInterval(() => { if (fs.existsSync(pics + '/first-waits.png')) plan_.visited = 1 }, 300)
await shot('first-done', h, 'chat', ['until Use my ChatGPT plan', 'wait 500', 'shot ' + pics + '/first-start.png', 'click Use my ChatGPT plan', 'until Open the page again', 'shot ' + pics + '/first-waits.png', 'until is connected', 'wait 500', 'shot ' + pics + '/first-connected.png', 'click Choose a model', 'until gpt-6.2-sol', 'wait 500', 'shot ' + pics + '/first-models.png', 'click gpt-6.2-sol', 'wait 1500', 'shot ' + pics + '/first-chosen.png', 'click Start chatting', 'wait 1000', 'type Hello', 'key Enter', 'until hello from the plan'], env0)
clearInterval(visit); for (const n of ['first-start', 'first-waits', 'first-connected', 'first-models', 'first-chosen']) if (fs.existsSync(`${pics}/${n}.png`) && !process.env.QUIET) print(`${pics}/${n}.png`, n)
ok('the plan answered with the chosen model', plan_.asked.at(-1)?.model === 'gpt-6.2-sol', plan_.asked); srv.close(); srv.closeAllConnections(); gone(h)
if (process.env.QUIET) { m.close(); m.closeAllConnections(); done() }
// The real window: a folder with the two programs, a person's home folder, and nothing set.
h = home('window', PORT); const box = h.dir + '/Bloody Hermes'; fs.mkdirSync(box); fs.copyFileSync(APP, box + '/bhermes-desktop' + EXE); fs.copyFileSync(BIN, box + '/bhermes' + EXE); keep(h)
const env = { ...base(h.dir), BHERMES_HOME: h.dir, BHERMES_DESKTOP_CONFIG: h.dir + '/desktop.json', ...(WIN ? {} : { TMPDIR: process.env.TMPDIR }) }
const p = spawn(box + '/bhermes-desktop' + EXE, [], { cwd: '/', env, stdio: 'ignore', detached: !WIN }); let left0 = null; p.on('exit', c => left0 = c)
await sleep(15000); ok('the window stays open', left0 === null, left0)
if (WIN) {
  const list = ps(`Get-CimInstance Win32_Process | ?{$_.Name -match 'bhermes|conhost|cmd.exe|bash'} | %{ "$($_.ProcessId) $($_.ParentProcessId) $($_.Name) $($_.CommandLine)" }; Get-Process | ?{$_.MainWindowTitle} | %{ "window: $($_.Name) '$($_.MainWindowTitle)'" }`); console.log(list)
  ok('its server runs beside it', /bhermes\.exe.*serve --stdio/.test(list)); ok('one window, with its title', /window: bhermes-desktop 'Bloody Hermes'/.test(list) && !/window: (bhermes |cmd|conhost|bash)/.test(list), list)
} else { const list = execFileSync('ps', ['-axo', 'pid,ppid,command'], { encoding: 'utf8' }).split('\n').filter(l => /bhermes/.test(l)).join('\n'); console.log(list); ok('its server runs beside it', /bhermes serve --stdio/.test(list)) }
try { screen(pics + '/screen.png'); print(pics + '/screen.png', 'screen') } catch (e) { console.log('no picture of the screen:', e.message) }
p.kill(); await sleep(3000)
if (WIN) { const left = ps(`@(Get-Process bhermes -ErrorAction SilentlyContinue).Count`).trim(); ok('the server ends with the app', left === '0', left) } else { const left = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8' }).split('\n').filter(l => /bhermes serve/.test(l)); ok('the server ends with the app', !left.length, left) }
m.close(); m.closeAllConnections(); done()
