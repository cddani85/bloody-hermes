// What the panels of the desktop app ask for: shells, the versions of one file, chats of other programs.
import { model, home, start, until, socket, ok, done, sleep, PORT, WIN } from './lib.mjs'
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 7, TOKEN = 'test-token-0123456789'
await model(MP); const h = home('panels', MP, 'checkpoints:\n  enabled: true\n'); process.umask(0o022)
const put = (p, t) => { const f = path.join(h.dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
put('.claude/projects/-w/one.jsonl', ['{"type":"user","cwd":"/nowhere","message":{"role":"user","content":"Fix the login page"}}', '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"Done."}]}}'].join('\n'))
put('.claude/projects/-w/empty.jsonl', '{"type":"summary","summary":"x"}')
put('.codex/sessions/2026/01/02/rollout-a.jsonl', ['{"type":"session_meta","payload":{"cwd":"/c"}}', ...Array.from({ length: 50 }, (_, i) => JSON.stringify({ type: 'response_item', payload: { type: 'message', role: i % 2 ? 'assistant' : 'user', content: [{ type: 'input_text', text: 'line ' + i }] } }))].join('\n'))
put('.bash_profile', 'PS1="> "\n')
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, SHELL: '/bin/bash', OPENAI_API_KEY: 'sk-must-not-show', TMUX: 'x' })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const open = async () => { const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); c.ask = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }; return c }
const c = await open()
const rest = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${line[1]}${p}`, { method, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { ...await r.json().catch(() => ({})), http: r.status } }

// Shells
const text = (c, id) => Buffer.concat(c.events.filter(e => e.type === 'terminal.output' && e.payload.id === id).map(e => Buffer.from(e.payload.data, 'base64'))).toString()
const t = await c.ask('terminal.open', { cwd: h.work, rows: 30, cols: 100 })
ok('shell: opens where it was asked to', t.id && t.cwd === h.work && (WIN ? /^(pwsh|powershell)/ : /^bash$/).test(t.shell), t); if (WIN) await until(() => /PS .*>/.test(text(c, t.id)), 30000)
// The same questions in the words of PowerShell, which answers Return and not a line feed.
const end = WIN ? '\r' : '\n', size = WIN ? '"$($Host.UI.RawUI.WindowSize.Height) $($Host.UI.RawUI.WindowSize.Width)"' : 'stty size'
await c.ask('terminal.write', { id: t.id, data: WIN ? size + '; "key=[$env:OPENAI_API_KEY$env:TMUX$env:HERMES_DASHBOARD_SESSION_TOKEN] $env:TERM"; "in " + (Get-Location).Path; "h\u00f6" + "he"\r' : 'stty size; echo key=[$OPENAI_API_KEY$TMUX$HERMES_DASHBOARD_SESSION_TOKEN] $TERM; pwd; echo höhe\n' })
ok('shell: size, environment, folder and accents', await until(() => /30 100/.test(text(c, t.id)) && /key=\[\] xterm-256color/.test(text(c, t.id)) && (WIN ? text(c, t.id).includes('in ' + h.work.replaceAll('/', '\\')) && /höhe/.test(text(c, t.id)) : text(c, t.id).includes('\n' + h.work) && /\nhöhe/.test(text(c, t.id)))), text(c, t.id))
await c.ask('terminal.resize', { id: t.id, rows: 10, cols: 40 }); await c.ask('terminal.write', { id: t.id, data: size + end })
ok('shell: a new size', await until(() => /10 40/.test(text(c, t.id))))
const lag = []
for (let i = 0; i < 20; i++) { const at = Date.now(); await c.ask('terminal.write', { id: t.id, data: WIN ? `"mark" + (${i}+1000)\r` : `echo mark$((${i}+1000))\n` }); await until(() => text(c, t.id).includes(`mark${1000 + i}`)); lag.push(Date.now() - at) }
ok('shell: an answer comes at once', lag.sort((a, b) => a - b)[10] < (WIN ? 250 : 60), lag)
await c.ask('terminal.write', { id: t.id, data: WIN ? '"0123456789012345678901234567890`n" * 300000; "THE-" + "END"\r' : 'yes 0123456789012345678901234567890 | head -c 30000000; echo THE-END\n' }); await sleep(1500)
const last = () => c.events.filter(e => e.type === 'terminal.output').at(-1).payload.at, held = last()
ok('shell: one that prints too fast waits for its reader', held < 2_500_000, held)
const ack = setInterval(() => c.raw('terminal.ack', { id: t.id, at: last() }), 20)
const tail = () => Buffer.concat(c.events.slice(-4).filter(e => e.type === 'terminal.output').map(e => Buffer.from(e.payload.data, 'base64'))).toString()
ok('shell: and goes on', await until(() => tail().includes('THE-END'), 30000)); clearInterval(ack)
ok('shell: the server answers meanwhile', (await rest('GET', '/api/status')).http === 200)
const d = await open(); const again = await d.ask('terminal.attach', { id: t.id })
ok('shell: another window takes it over with the last lines', Buffer.from(again.data ?? '', 'base64').toString().includes('THE-END') && again.running, { ...again, data: 0 })
await d.ask('terminal.write', { id: t.id, data: 'exit 3' + end })
ok('shell: its end', (await d.event('terminal.exit'))?.payload.code === 3, d.events.filter(e => e.type === 'terminal.exit'))
await d.ask('terminal.close', { id: t.id }); ok('shell: forgotten', (await d.ask('terminal.list')).terminals.length === 0 && (await d.ask('terminal.write', { id: t.id, data: 'x' })).code === 4007)
const long = await d.ask('terminal.open', { cwd: '/does/not/exist' }); await d.ask('terminal.write', { id: long.id, data: WIN ? '"R" + (1+1); Start-Sleep 7654\r' : 'stty raw -echo; echo R$((1+1)); sleep 7654\n' }); await until(() => text(d, long.id).includes('R2'))
await d.ask('terminal.write', { id: long.id, data: 'x'.repeat(300000) })
ok('shell: a lost folder is the home folder', long.cwd === h.dir, long); await sleep(300); await d.ask('terminal.close', { id: long.id })
ok('shell: closing ends what runs in it, also when it never reads', await until(() => WIN ? execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "ParentProcessId=${s.pid}" | Where-Object { $_.Name -match 'pwsh|powershell' }).Count`], { encoding: 'utf8' }).trim() === '0' : !execFileSync('ps', ['-axo', 'args'], { encoding: 'utf8' }).split('\n').includes('sleep 7654')))

// Versions of one file
const a = await c.call('session.create', { cwd: h.work, source: 'desktop' }), sid = a.session_id, plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`, A = path.join(h.work, 'a.txt')
const say = async o => { const n = c.events.length; await c.call('prompt.submit', { session_id: sid, text: 'go ' + plan(o) }); return c.turn(sid, n) }
c.onask = m => c.send(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { choice: 'once' } })); await c.ask('client.capabilities', { server_requests: true })
fs.writeFileSync(A, 'one\n'); fs.chmodSync(A, 0o640)
await say({ steps: [[['read_file', { path: 'a.txt' }]], [['write_file', { path: 'a.txt', content: 'two\n' }]]], final: 'x' }); await say({ steps: [[['write_file', { path: 'a.txt', content: 'three\n' }]]], final: 'y' })
let v = await c.ask('rollback.file_history', { session_id: sid, path: 'a.txt' })
ok('versions: both are there', v.enabled && v.versions?.length === 2 && v.versions[0].timestamp > 1e9 && !v.matches, v)
const old = v.versions?.[1]?.hash, seen = await c.ask('rollback.file_history', { session_id: sid, path: A, hash: old })
ok('versions: one of them', seen.preview?.text === 'one\n' && /-three\n\+one/.test(seen.preview.diff) && seen.preview.diff.startsWith('--- a/a.txt'), seen)
fs.writeFileSync(A, 'mine\n')
ok('versions: a file that changed since is left alone', (await c.ask('rollback.file_restore', { session_id: sid, path: 'a.txt', hash: old, current_hash: v.current_hash })).error?.includes('changed on disk') && fs.readFileSync(A, 'utf8') === 'mine\n')
v = await c.ask('rollback.file_history', { session_id: sid, path: 'a.txt' }); const back = await c.ask('rollback.file_restore', { session_id: sid, path: 'a.txt', hash: old, current_hash: v.current_hash })
v = await c.ask('rollback.file_history', { session_id: sid, path: 'a.txt' })
ok('versions: put back, with its rights, and the other kept', back.ok && fs.readFileSync(A, 'utf8') === 'one\n' && (WIN || (fs.statSync(A).mode & 0o777) === 0o640) && v.versions.length >= 3, { back, v })
fs.symlinkSync(WIN ? 'C:/Windows/win.ini' : '/etc/passwd', path.join(h.work, 'link'))
for (const p of ['../config.yaml', '/etc/passwd', 'link', 'gone.txt', '']) ok('versions: refused ' + p, (await c.ask('rollback.file_history', { session_id: sid, path: p })).error)

// Chats of other programs
const l = await c.ask('session.foreign.list', { limit: 2 })
ok('import: a page of them', l.sessions?.length + l.unreadable === 2 && l.next_offset === 2, l)
const all = (await c.ask('session.foreign.list')).sessions, one = all.find(x => x.source === 'claude'), two = all.find(x => x.source === 'codex')
ok('import: what they are', all.length === 2 && one.title === 'Fix the login page' && one.turn_count === 2 && two.label === 'Codex CLI' && !JSON.stringify(all).includes('.jsonl'), all)
const look = await c.ask('session.foreign.preview', { id: two.id })
ok('import: a look at the last forty', look.messages?.length === 40 && look.total === 50 && look.truncated && look.already_imported === null && look.messages.at(-1).content === 'line 49', { ...look, messages: 0 })
const im = await c.ask('session.foreign.import', { id: one.id })
ok('import: done once', im.session_id && !im.already_imported && (await c.ask('session.foreign.import', { id: one.id })).already_imported && (await c.ask('session.foreign.preview', { id: one.id })).already_imported === im.session_id, im)
ok('import: the chat opens', (await c.ask('session.resume', { session_id: im.session_id })).messages?.some(m => JSON.stringify(m).includes('Fix the login page')))
ok('import: a path is no name', (await c.ask('session.foreign.preview', { id: '/etc/passwd' })).error && (await c.ask('session.foreign.list', { source: 'x' })).error)

// Deleting a file: one file or an empty folder, inside this test's own folder
const del = p => rest('DELETE', '/api/files', { path: path.join(h.work, p) })
fs.mkdirSync(path.join(h.work, 'd')); fs.writeFileSync(path.join(h.work, 'd/x'), '1')
ok('delete: a folder with something in it stays', (await del('d')).http === 409 && fs.existsSync(path.join(h.work, 'd/x')))
ok('delete: a file, then its empty folder', (await del('d/x')).ok && (await del('d')).ok && !fs.existsSync(path.join(h.work, 'd')))
fs.symlinkSync(A, path.join(h.work, 'near'))
ok('delete: a link, not what it points to', (await del('near')).ok && fs.existsSync(A))
ok('delete: what is not there', (await del('nothing')).http === 404)
s.kill(); await s.gone; done()
