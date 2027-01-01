// Draws the app's screens into pictures, then opens its real window as a double-click does, with only
// what lies beside it, and looks at the screen. The model is the scripted one.
import { model, home, ok, done, sleep, until, base, seen, WIN, EXE, PORT, BIN } from '../server/lib.mjs'
import { print, screen, ps } from './pic.mjs'
import fs from 'node:fs'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const APP = process.env.DESKTOP || fileURLToPath(new URL('../../desktop/bhermes-desktop' + EXE, import.meta.url)), m = await model(PORT)
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
async function run(name, h, args, secs = 90, env = {}) {
  const p = spawn(APP, args, { cwd: h.work, env: { ...base(h.dir), BHERMES_HOME: h.dir, BHERMES_BIN: BIN, BHERMES_DESKTOP_CONFIG: h.dir + '/desktop.json', ...env } }); let out = ''
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('error', e => out += e); const t = setTimeout(() => p.kill('SIGKILL'), secs * 1000), code = await new Promise(r => p.on('close', r)); clearTimeout(t)
  console.log(name, 'exit', code, out.slice(-1500)); return code
}
const keep = h => fs.writeFileSync(h.dir + '/desktop.json', JSON.stringify({ cwd: h.work }))
fs.mkdirSync('pics', { recursive: true })
for (const [name, route, more, extra] of [['chat', 'chat', ['--do', 'until Ask', '--do', 'wait 1500', '--do', 'shot pics/chat-empty.png'], ''], ['settings', 'settings/appearance', ['--do', 'wait 4000'], ''], ['connections', 'connections', ['--do', 'wait 4000'], '']]) {
  const h = home('look', PORT, extra); keep(h); const file = `pics/${name}.png`
  const code = await run(name, h, ['--shot', route, file, ...more]); ok('picture of ' + name, code === 0 && fs.existsSync(file), code); if (fs.existsSync(file)) print(file, name); try { fs.rmSync(h.dir, { recursive: true }) } catch {}
}
// The real window: a folder with the two programs, a person's home folder, and nothing set.
const h = home('window', PORT), box = h.dir + '/Bloody Hermes'; fs.mkdirSync(box); fs.copyFileSync(APP, box + '/bhermes-desktop' + EXE); fs.copyFileSync(BIN, box + '/bhermes' + EXE); keep(h)
const env = { ...base(h.dir), BHERMES_HOME: h.dir, BHERMES_DESKTOP_CONFIG: h.dir + '/desktop.json', ...(WIN ? {} : { TMPDIR: process.env.TMPDIR }) }
const p = spawn(box + '/bhermes-desktop' + EXE, [], { cwd: '/', env, stdio: 'ignore', detached: !WIN }); let gone = null; p.on('exit', c => gone = c)
await sleep(15000); ok('the window stays open', gone === null, gone)
if (WIN) {
  const list = ps(`Get-CimInstance Win32_Process | ?{$_.Name -match 'bhermes|conhost|cmd.exe|bash'} | %{ "$($_.ProcessId) $($_.ParentProcessId) $($_.Name) $($_.CommandLine)" }; Get-Process | ?{$_.MainWindowTitle} | %{ "window: $($_.Name) '$($_.MainWindowTitle)'" }`); console.log(list)
  ok('its server runs beside it', /bhermes\.exe.*serve --stdio/.test(list)); ok('one window, with its title', /window: bhermes-desktop 'Bloody Hermes'/.test(list) && !/window: (bhermes |cmd|conhost|bash)/.test(list), list)
} else { const list = execFileSync('ps', ['-axo', 'pid,ppid,command'], { encoding: 'utf8' }).split('\n').filter(l => /bhermes/.test(l)).join('\n'); console.log(list); ok('its server runs beside it', /bhermes serve --stdio/.test(list)) }
try { screen('pics/screen.png'); print('pics/screen.png', 'screen') } catch (e) { console.log('no picture of the screen:', e.message) }
p.kill(); await sleep(3000)
if (WIN) { const left = ps(`@(Get-Process bhermes -ErrorAction SilentlyContinue).Count`).trim(); ok('the server ends with the app', left === '0', left) } else { const left = execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8' }).split('\n').filter(l => /bhermes serve/.test(l)); ok('the server ends with the app', !left.length, left) }
m.close(); m.closeAllConnections(); done()
