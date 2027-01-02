// The small commands on the real program, and settings that show in what the model is sent.
// PORT is the first of four.
import fs from 'node:fs'; import net from 'node:net'; import { execFileSync } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'
import { PORT, WIN, model, home, start, ok, done, seen, until } from './lib.mjs'
await model(PORT)
const run = async (h, args, env, stdin) => { const p = start(h, args, env); p.stdin.end(stdin); await p.gone; return p }
const said = p => [p.code, p.out, p.err]
const git = (d, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: d, stdio: 'pipe' }).toString()
let h = home('small', PORT, 'moa:\n  presets:\n    duo:\n      reference_models: [{provider: custom, model: mock-b}]\n'), p

p = await run(h, ['prompt-size', '--json']); ok('prompt-size', JSON.parse(p.out).system_prompt.bytes > 1000, said(p))
p = await run(h, ['project', 'create', 'Alpha One', '.', '--use']); ok('a project is made', p.code === 0, said(p))
p = await run(h, ['project', 'list']); ok('and listed', /Alpha One/.test(p.out), said(p))
p = await run(h, ['moa', 'list']); ok('presets are listed, in lines', /\n\s+1\. custom:mock-b/.test(p.out) && !p.out.includes('\\n'), said(p))
p = await run(h, ['moa', 'configure', 'trio', '--reference', 'custom:mock-a', '--aggregator', 'custom:mock-b']); ok('one is made', p.code === 0 && /trio/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8')), said(p))
p = await run(h, ['moa', 'delete', 'trio', '--yes']); ok('and deleted', p.code === 0 && !/trio/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8')), said(p))
p = await run(h, ['slack', 'manifest']); ok('a Slack manifest', JSON.parse(p.out).features.slash_commands.length > 20, said(p))
p = await run(h, ['journey', '--json']); ok('journey', p.code === 0 && JSON.parse(p.out), said(p))
for (const a of [['usage', '--nope'], ['project', 'nope'], ['peer', 'nope'], ['slack'], ['verify', '--phase', 'x']]) { p = await run(h, a); ok(a.join(' ') + ' is wrong use', p.code === 2, p) }

// ---- verify: a project with a build step and a server ----
fs.writeFileSync(h.work + '/package.json', JSON.stringify({ name: 'x', scripts: { build: 'node -e "console.log(1)"', start: `node srv.js --port ${PORT + 1}` } }))
fs.writeFileSync(h.work + '/srv.js', `require('http').createServer((q, r) => r.end('hi')).listen(${PORT + 1}, '127.0.0.1')`)
p = await run(h, ['verify', '--json', '--phase', 'build', '--phase', 'start', '--ready-timeout', '20']); ok('a project is built, started and ended', p.code === 0 && JSON.parse(p.out).ok === true, said(p))
ok('its server is gone', await new Promise(r => net.connect(PORT + 1, '127.0.0.1').on('connect', () => r(false)).on('error', () => r(true))))
fs.writeFileSync(h.work + '/package.json', JSON.stringify({ name: 'x', scripts: { build: 'node -e "process.exit(3)"' } }))
p = await run(h, ['verify', '--phase', 'build']); ok('a broken build fails', p.code === 1 && /FAIL/.test(p.out), said(p))

// ---- profiles ----
p = await run(h, ['profile', 'create', 'bob']); fs.writeFileSync(h.dir + '/profiles/bob/.env', 'X_API_KEY=very-secret\n'); fs.writeFileSync(h.dir + '/profiles/bob/SOUL.md', 'I am Bob.')
p = await run(h, ['profile', 'export', 'bob']); const ball = (p.out.match(/Wrote (\S+\.tar\.gz)/) || [])[1]
ok('a profile is packed without its keys', ball && !/\.env/.test(execFileSync('tar', ['tzf', ball]).toString()), said(p))
p = await run(h, ['profile', 'import', ball, '--name', 'bob2']); ok('and unpacked', p.code === 0 && fs.readFileSync(h.dir + '/profiles/bob2/SOUL.md', 'utf8') === 'I am Bob.', said(p))
if (!WIN) {
  p = await run(h, ['profile', 'alias', 'bob']); ok('it gets a command', p.code === 0 && /-p/.test(fs.readFileSync(h.dir + '/.local/bin/bob', 'utf8')), said(p))
  p = await run(h, ['profile', 'alias', 'bob', '--remove']); ok('and loses it', p.code === 0 && !fs.existsSync(h.dir + '/.local/bin/bob'), said(p))
}
const dist = h.dir + '/dist.git.work'; fs.mkdirSync(dist); fs.writeFileSync(dist + '/distribution.yaml', 'name: helper\nversion: 1.0.0\ndescription: Helps\n'); fs.writeFileSync(dist + '/SOUL.md', 'one'); git(dist, 'init', '-q'); git(dist, 'add', '-A'); git(dist, 'commit', '-qm', 'a')
p = await run(h, ['profile', 'install', dist, '--yes']); ok('a distribution is installed', p.code === 0 && fs.readFileSync(h.dir + '/profiles/helper/SOUL.md', 'utf8') === 'one', said(p))
fs.writeFileSync(dist + '/SOUL.md', 'two'); git(dist, 'commit', '-qam', 'b'); fs.writeFileSync(h.dir + '/profiles/helper/config.yaml', 'mine: 1\n')
p = await run(h, ['profile', 'update', 'helper', '--yes']); ok('and updated, with its settings kept', p.code === 0 && fs.readFileSync(h.dir + '/profiles/helper/SOUL.md', 'utf8') === 'two' && /mine/.test(fs.readFileSync(h.dir + '/profiles/helper/config.yaml', 'utf8')), said(p))

// ---- a peer: another agent behind its API server ----
const far = home('peer', PORT), api = start(far, ['api-server', '--port', String(PORT + 2)], { API_SERVER_KEY: 'peer-key-0123456789abcdef' })
await until(() => new Promise(r => { const s = net.connect(PORT + 2, '127.0.0.1').on('connect', () => { s.end(); r(true) }).on('error', () => r(false)) }))
p = await run(h, ['peer', 'add', 'lab', '--url', `http://127.0.0.1:${PORT + 2}`, '--key', 'peer-key-0123456789abcdef']); ok('a peer is added, its key only in .env', p.code === 0 && !fs.readFileSync(h.dir + '/config.yaml', 'utf8').includes('peer-key') && !p.out.includes('peer-key-'), said(p))
p = await run(h, ['peer', 'dm', 'lab', 'say {{"final":"hello from the lab"}}']); ok('it answers', p.code === 0 && p.out.includes('hello from the lab'), said(p))
p = await run(h, ['peer', 'run', 'lab', 'work {{"final":"finished"}}', '--json']); const id = p.out && JSON.parse(p.out).run_id; ok('a long task starts', p.code === 0 && id, said(p))
const end = await until(async () => { const q = await run(h, ['peer', 'status', 'lab', id, '--json']); return /completed/.test(q.out) && q }); ok('and ends', end, end)
p = await run(h, ['peer', 'add', 'lab', '--url', `http://127.0.0.1:${PORT + 2}`, '--key', 'wrong-key-0123456789']); p = await run(h, ['peer', 'dm', 'lab', 'x']); ok('a wrong key fails without being shown', p.code === 1 && !(p.out + p.err).includes('wrong-key'), said(p))
api.kill(); await api.gone

// ---- migrate xai ----
h = home('xai', PORT); fs.writeFileSync(h.dir + '/config.yaml', 'model:\n  provider: xai\n  default: grok-4-0709 # mine\n')
p = await run(h, ['migrate', 'xai']); ok('the retired model is named', /grok-4-0709/.test(p.out) && /grok-4-0709/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8')), said(p))
p = await run(h, ['migrate', 'xai', '--apply']); ok('and replaced', /default: grok-4\.3/.test(fs.readFileSync(h.dir + '/config.yaml', 'utf8')) && fs.readdirSync(h.dir).some(f => /config\.yaml\..*(bak|xai)/.test(f)), [...said(p), fs.readdirSync(h.dir), fs.readFileSync(h.dir + "/config.yaml", "utf8")])

// ---- settings that show in a request ----
h = home('sets', PORT, 'platform_hints: {cli: {append: HINT-A}}\nprefill_messages_file: pre.json\nfile_read_max_chars: 2000\n')
fs.appendFileSync(h.dir + '/config.yaml', 'agent:\n  parallel_tool_call_guidance: false\n  budget_warning_ratio: 0.5\n  coding_instructions: RULE-B\n')
fs.writeFileSync(h.dir + '/pre.json', '[{"role":"user","content":"EARLIER"},{"role":"assistant","content":"yes"}]'); fs.writeFileSync(h.work + '/big.txt', 'line of text\n'.repeat(1000))
let n = seen.length; await run(h, ['-z', '{{"steps":[[["read_file",{"path":"big.txt"}]],[["read_file",{"path":"big.txt","offset":5}]]],"final":"x"}}', '--max-turns', '4'], { HERMES_ENVIRONMENT_HINT: 'HINT-C', HERMES_WRITE_SAFE_ROOT: h.work })
let m = seen.slice(n), sys = m[0].body.messages[0].content
ok('parts of the prompt follow the settings', !sys.includes('# Parallel tool calls') && ['RULE-B', 'HINT-A', 'HINT-C', '# Finishing the job'].every(w => sys.includes(w)), sys.slice(-600))
ok('the earlier messages stand first', m[0].body.messages[1].content === 'EARLIER')
ok('a file is read in smaller parts', m[1].body.messages.at(-1).content.length < 3200, m[1].body.messages.at(-1).content.length)
ok('the model hears that its calls run out', JSON.stringify(m.at(-1).body.messages).includes('iteration budget'))
n = seen.length; await run(h, ['-z', `{{"steps":[[["write_file",{"path":${JSON.stringify(h.dir + '/away.txt')},"content":"x"}]]],"final":"x"}}`], { HERMES_WRITE_SAFE_ROOT: h.work })
ok('files stay under HERMES_WRITE_SAFE_ROOT', !fs.existsSync(h.dir + '/away.txt') && /HERMES_WRITE_SAFE_ROOT/.test(JSON.stringify(seen.at(-1).body.messages)))
n = seen.length; await run(h, ['-z', 'hi'], { HERMES_IGNORE_USER_CONFIG: '1' }); ok('HERMES_IGNORE_USER_CONFIG leaves the file out', seen.length === n)

// ---- old sessions and logs, while a server runs ----
h = home('old', PORT, 'sessions: {auto_prune: true, retention_days: 30, auto_archive: true, auto_archive_days: 2}\n')
for (const w of ['first', 'second', 'third']) await run(h, ['-z', w])
const db = new DatabaseSync(h.dir + '/bhermes.db'), ids = db.prepare('SELECT id FROM sessions ORDER BY started, rowid').all().map(x => x.id), now = Math.floor(Date.now() / 1000)
const age = (id, days) => { db.prepare('UPDATE sessions SET started = ? WHERE id = ?').run(now - days * 86400, id); db.prepare('UPDATE messages SET at = ? WHERE session = ?').run(now - days * 86400, id) }
try { age(ids[0], 40); age(ids[1], 5) } catch (e) { ok('the store can be changed', false, [String(e), db.prepare("SELECT sql FROM sqlite_master WHERE name='messages'").get()]) }
db.close(); fs.mkdirSync(h.dir + '/logs', { recursive: true }); fs.writeFileSync(h.dir + '/logs/agent.log', 'x'.repeat(5_100_000))
const s = start(h, ['serve', '--port', String(PORT + 3)], {}); const gone = await until(() => { const d = new DatabaseSync(h.dir + '/bhermes.db', { readOnly: true }); try { return !d.prepare('SELECT 1 FROM sessions WHERE id = ?').get(ids[0]) && d.prepare('SELECT archived FROM srv_meta WHERE id = ?').get(ids[1])?.archived === 1 && d.prepare('SELECT 1 FROM sessions WHERE id = ?').get(ids[2]) } catch { return false } finally { d.close() } })
ok('an old session is deleted, a quiet one archived, a new one kept', gone, s.err)
ok('a big log is moved away', fs.statSync(h.dir + '/logs/agent.log').size < 1_000_000 && fs.statSync(h.dir + '/logs/agent.log.1').size > 5_000_000)
s.kill(); await s.gone
done()
