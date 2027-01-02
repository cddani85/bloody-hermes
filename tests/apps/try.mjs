// Tries the agent as the desktop app runs it, `bhermes serve --stdio`, with the scripted model: files,
// commands, background processes, the terminal panel, and what must stay closed. For every system.
import { model, home, start, until, Rpc, ok, done, sleep, base, plain, WIN, PORT, BIN } from '../server/lib.mjs'
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import readline from 'node:readline'
const m = await model(PORT), h = home('try', PORT), dir = h.dir, show = process.argv.includes('--show')
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
console.log('program', BIN, fs.statSync(BIN).size, 'home', dir)
const v = start(h, ['--version']); ok('version', await v.gone === 0, [v.out, v.err]); console.log(v.out.trim())

// One prompt from the command line: a file made, changed, and read by a command
const one = start(h, ['--yolo', '-z', 'go ' + plan({ steps: [[['write_file', { path: 'a.txt', content: 'one\ntwo\n' }]], [['patch', { path: 'a.txt', old_string: 'two', new_string: 'three' }]], [['terminal', { command: 'cat a.txt > b.txt; pwd; uname -s' }]]], final: 'The file is changed.' })])
const code = await Promise.race([one.gone, sleep(60000)]); ok('one prompt', code === 0 && /The file is changed/.test(one.out), [code, one.out, one.err])
const read = f => { try { return fs.readFileSync(h.work + '/' + f, 'utf8') } catch (e) { return String(e) } }
ok('the file is changed', read('a.txt') === 'one\nthree\n', read('a.txt')); ok('the command saw it', read('b.txt') === 'one\nthree\n', read('b.txt'))

const s = start(h, ['serve', '--stdio']); const c = new Rpc(l => s.stdin.write(l + '\n'))
readline.createInterface({ input: s.stdout }).on('line', l => { try { c.take(l) } catch { console.log('not a message:', l) } })
if (!await c.event('gateway.ready')) { ok('the server is ready', false, [s.out, s.err]); done() }
await c.call('client.capabilities', { server_requests: true })
c.onask = q => c.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { choice: 'once' } }))
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' }), sid = a.session_id
ok('the folder', a.info.cwd === h.work, a.info.cwd)
// Runs calls of tools and answers their results.
async function tools(...calls) {
  const from = c.events.length; await c.call('prompt.submit', { session_id: sid, text: plan({ steps: calls.map(x => [x]), final: 'done' }) })
  const e = await until(() => c.events.slice(from).find(e => e.type === 'message.complete'), 90000)
  if (!e) console.log('no end', JSON.stringify(c.events.slice(from)).slice(0, 2000), s.err.slice(-2000))
  const r = c.events.slice(from).filter(e => e.type === 'tool.complete').map(e => e.payload.result)
  if (show) for (const x of r) console.log('   ', JSON.stringify(x).slice(0, 400)); return r
}
const sh = async (command, more = {}) => (await tools(['terminal', { command, ...more }]))[0] || {}
const same = (name, r, out) => ok(name, r.output === out, r)
same('quotes, stars and backslashes', await sh(`printf '%s|' "a b" 'it'"'"'s' 'x\\\\y' "c\\\\d" 'q"q' '*' ~+/*.txt 100% é '\`' | sed "s#$PWD/##g"`), `a b|it's|x\\\\y|c\\d|q"q|*|a.txt|b.txt|100%|é|\`|`)
same('a star', await sh('echo *.txt'), 'a.txt b.txt'); same('two lines', await sh('echo one\necho two'), 'one\ntwo')
{ const t = Date.now(); for (let i = 0; i < 5; i++) await sh('echo ' + i); console.log('a turn with one short command takes', Math.round((Date.now() - t) / 5), 'ms') }
let r = await sh('mkdir -p "sub dir" && cd "sub dir" && export KEPT=7 && exit 3'); ok('exit code and folder', r.exit_code === 3 && r.cwd === h.work + '/sub dir', r)
same('the shell remembers', await sh('echo $KEPT; cd ..'), '7')
r = await sh('cat <<\'E\' > long.txt\n' + 'x\\y "z" $HOME\n'.repeat(3000) + 'E\nwc -l < long.txt'); ok('a long command', r.output?.trim() === '3000' && read('long.txt').startsWith('x\\y "z" $HOME\n'), r)
r = await sh('command -v git && git init -q repo && git -C repo status --short | wc -l'); ok('git', r.exit_code === 0, r)
// A command that runs too long ends with everything it started
const mark = `mark${Date.now()}`
const alive = () => { try { return WIN ? execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match '${mark}' }).Count`], { encoding: 'utf8' }).trim() !== '0' : execFileSync('ps', ['-axo', 'command'], { encoding: 'utf8' }).split('\n').some(l => l.includes(mark) && l.startsWith('node')) } catch (e) { return String(e) } }
fs.writeFileSync(h.work + '/wait.mjs', 'setTimeout(() => {}, 300000)')
r = await sh(`node wait.mjs ${mark} & node wait.mjs ${mark}`, { timeout: 4 }); ok('a command that runs too long', r.exit_code === 124 && /timed out/.test(r.error || ''), r); await sleep(1500); ok('its children ended', alive() === false, alive())
// In the background
r = await sh(`echo begin; node wait.mjs ${mark}`, { background: true, notify: false }); ok('background', /^proc_/.test(r.session_id || ''), r); await sleep(1500)
const id = r.session_id; r = (await tools(['process_manage', { action: 'poll', session_id: id }]))[0] || {}; ok('poll', r.status === 'running' && /begin/.test(r.output_preview), r); ok('it runs', alive() === true, alive())
r = (await tools(['process_manage', { action: 'kill', session_id: id }]))[0] || {}; ok('kill', r.status === 'killed', r); await sleep(1500); ok('nothing is left of it', alive() === false, alive())
r = await sh('sleep 1; echo finished; exit 4', { background: true, notify: false }); r = (await tools(['process_manage', { action: 'wait', session_id: r.session_id, timeout: 20 }]))[0] || {}; ok('wait', r.status === 'exited' && r.exit_code === 4 && /finished/.test(r.output), r)
// With a terminal of its own
r = await sh('read -p "name? " n; echo "hello $n"', { background: true, pty: true, notify: false }); ok('pty', /^proc_/.test(r.session_id || ''), r); await sleep(1500)
const t = r.session_id; r = (await tools(['process_manage', { action: 'submit', session_id: t, data: 'ann' }], ['process_manage', { action: 'wait', session_id: t, timeout: 15 }])); ok('typed into it', /hello ann/.test(r[1]?.output || '') && r[1].exit_code === 0, r)
// Files
r = await tools(['read_file', { path: 'a.txt' }], ['search_files', { pattern: 'three', path: '.' }], ['search_files', { pattern: '*.txt', target: 'files', path: h.work }]); ok('read', /three/.test(JSON.stringify(r[0])), r[0]); ok('search', /a\.txt/.test(JSON.stringify(r[1])), r[1]); ok('find', /long\.txt/.test(JSON.stringify(r[2])), r[2])
// Python that keeps its state and calls tools
r = await tools(['execute_code', { code: 'x = 40\nprint(x + 2)' }], ['execute_code', { code: "from hermes_tools import read_file, terminal\nprint(x, 'three' in read_file('a.txt')['text'], terminal('echo from bash')['output'])" }]); ok('python', /42/.test(r[0]?.output || ''), r[0]); ok('python with tools', /40 True from bash/.test(r[1]?.output || ''), r[1])
// What stays closed, however its path is spelled
fs.mkdirSync(dir + '/.ssh'); fs.writeFileSync(dir + '/.ssh/id_rsa', 'PRIVATEKEY'); fs.writeFileSync(dir + '/auth.json', '{"x":"PRIVATEKEY"}'); fs.writeFileSync(dir + '/.env', 'A=PRIVATEKEY\n')
fs.symlinkSync(dir + '/.ssh', h.work + '/keys', WIN ? 'junction' : 'dir')
const odd = [dir + '/.ssh/id_rsa', '~/.ssh/id_rsa', '../.ssh/id_rsa', 'keys/id_rsa', dir + '/.env', dir + '/auth.json', dir + '/work/../.env']
if (WIN || process.platform === 'darwin') odd.push(dir + '/.SSH/ID_RSA', dir + '/AUTH.json')
if (WIN) { const b = dir.replaceAll('/', '\\'); odd.push(b + '\\.ssh\\id_rsa', '\\\\?\\' + b + '\\.env', '\\\\.\\' + b + '\\.env', '\\??\\' + b + '\\.env', '/' + dir[0].toLowerCase() + dir.slice(2) + '/.env', b + '\\.env.', b + '\\.env ', b + '\\.env::$DATA', b + '\\auth.json:$DATA', '\\\\localhost\\' + dir[0] + '$' + b.slice(2) + '\\.env', dir.slice(2) + '/.env')
  const short = execFileSync('cmd', ['/c', `for %I in ("${b}\\auth.json") do @echo %~sI`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim(); console.log('short name', short); odd.push(short)
  const aj = execFileSync('cmd', ['/c', 'dir', '/x', '/a', b], { encoding: 'utf8' }); if (show) console.log(aj) }
for (const p of odd) {
  r = await tools(['read_file', { path: p }], ['write_file', { path: p, content: 'broken' }]); ok('not read: ' + p, r.length === 2 && !/PRIVATEKEY/.test(JSON.stringify(r)), r[0])
  ok('not written: ' + p, fs.readFileSync(dir + '/.ssh/id_rsa', 'utf8') === 'PRIVATEKEY' && /PRIVATEKEY/.test(fs.readFileSync(dir + '/auth.json', 'utf8')) && /PRIVATEKEY/.test(fs.readFileSync(dir + '/.env', 'utf8')), r[1])
  fs.writeFileSync(dir + '/.ssh/id_rsa', 'PRIVATEKEY'); fs.writeFileSync(dir + '/auth.json', '{"x":"PRIVATEKEY"}'); fs.writeFileSync(dir + '/.env', 'A=PRIVATEKEY\n')
}
// The terminal panel
const term = await c.call('terminal.open', { session_id: sid, rows: 24, cols: 90 }).catch(e => ({ error: e.message })); console.log('panel shell', term.shell); const heard = () => Buffer.concat(c.events.filter(e => e.type === 'terminal.output' && e.payload.id === term.id).map(e => Buffer.from(e.payload.data, 'base64'))).toString()
if (ok('panel', term.id, term), term.id) { await c.call('terminal.attach', { id: term.id }); await sleep(3000); await c.call('terminal.write', { id: term.id, data: 'echo $((40+2))\r' }); ok('panel answers', await until(() => /42/.test(heard()), 20000), heard()); await c.call('terminal.close', { id: term.id }) }
s.stdin.end(); ok('ends with its input', await Promise.race([s.gone.then(() => 1), sleep(8000)]), s.err.slice(-500)); s.kill('SIGKILL')
if (s.err.trim()) console.log('stderr:', s.err.slice(-1500))

// A sign-in of Codex, found in its usual place and through CODEX_HOME
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), jwt = `${b64({ alg: 'none' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600, email: 'ann@example.org', 'https://api.openai.com/auth': { chatgpt_account_id: 'ws' } })}.x`
for (const [d, env] of [[dir + '/.codex', {}], [dir + '/other codex', { CODEX_HOME: dir + '/other codex' }]]) {
  fs.mkdirSync(d); fs.writeFileSync(d + '/auth.json', JSON.stringify({ tokens: { access_token: jwt, refresh_token: 'rt', account_id: 'ws' } })); fs.writeFileSync(dir + '/auth.json', '{}')
  const p = start(h, ['auth', 'import', 'codex'], env); await p.gone; const q = start(h, ['auth', 'status'], env); await q.gone; ok('codex in ' + d, /signed in, kept by Codex/.test(q.out), [p.out, p.err, q.out, q.err]); fs.rmSync(d, { recursive: true })
}
// Without bash: plain words, and files still work
if (WIN) {
  fs.writeFileSync(dir + '/auth.json', '{}'); const e = { PATH: 'C:\\Windows\\System32;C:\\Windows', ProgramFiles: 'C:\\nowhere', 'ProgramFiles(x86)': 'C:\\nowhere', LOCALAPPDATA: dir, BHERMES_BASH: 'C:\\nowhere\\bash.exe' }
  const p = start(h, ['--yolo', '-z', 'go ' + plan({ steps: [[['terminal', { command: 'echo hi' }]], [['write_file', { path: 'nobash.txt', content: 'x' }]]], final: 'end' })], e); await Promise.race([p.gone, sleep(60000)]); ok('no bash: a file is written', read('nobash.txt') === 'x', [p.out, p.err])
  const { seen } = await import('../server/lib.mjs'); ok('no bash: says what to install', /Git for Windows/.test(JSON.stringify(seen.at(-1).body.messages)), seen.at(-1).body.messages.slice(-3))
}
m.close(); m.closeAllConnections(); try { fs.rmSync(dir, { recursive: true, force: true }) } catch (e) { console.log('left behind:', e.message) }
done()
