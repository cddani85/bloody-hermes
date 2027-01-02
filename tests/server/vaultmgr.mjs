// Logins out of Bitwarden and 1Password, with stand-ins for their programs: unlock, list, fill into a
// page without the password in any answer, lock, and switching one off. Filling needs a Chromium.
import { model, home, start, until, socket, ok, done, PORT } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 3, WEB = PORT + 4, TOKEN = 'test-token-0123456789', PASS = 'pw "secret" \\ 77', MASTER = 'correct horse'
const m = await model(MP), h = home('vaultmgr', MP, 'tools:\n  tool_search: off\n'), bin = path.join(h.dir, 'bin'); fs.mkdirSync(bin)
const site = `http://127.0.0.1:${WEB}`, log = path.join(h.dir, 'calls')
const prog = (name, body) => fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\nconst fs=require('fs'),a=process.argv.slice(2),e=process.env;fs.appendFileSync(${JSON.stringify(log)},${JSON.stringify(name)}+' '+a.join(' ')+' env:'+Object.keys(e).sort().join()+'\\n');const no=s=>{console.error(s);process.exit(1)};${body}`, { mode: 0o755 })
prog('bw', `if(a[0]==='unlock'){if(e.HERMES_BW_MASTER!==${JSON.stringify(MASTER)})no('Invalid master password '+e.HERMES_BW_MASTER);console.log('bwkey1');process.exit(0)}
if(e.BW_SESSION!=='bwkey1')no('Vault is locked.');if(a[0]==='list')console.log(JSON.stringify([{id:'aa-1',type:1,name:'Shop',login:{username:'ada',password:${JSON.stringify(PASS)},uris:[{uri:${JSON.stringify(site)}}]}},{id:'note-1',type:2,name:'Note'}]));
else if(a[1]==='password')process.stdout.write(${JSON.stringify(PASS)});else if(a[1]==='totp')console.log('123456');else no('what?')`)
prog('op', `if(a[0]==='signin'){let w='';process.stdin.on('data',d=>w+=d).on('end',()=>{if(w.trim()!==${JSON.stringify(MASTER)})no('wrong');console.log('opkey1')})}
else if(!Object.entries(e).some(([k,v])=>k.startsWith('OP_SESSION')&&v==='opkey1'))no('you are not signed in');else if(a[1]==='list')console.log(JSON.stringify([{id:'op1',title:'Bank',urls:[{href:'https://bank.example/in'}],vault:{id:'v1'},additional_information:'bob'}]))`)
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>In</title><form><input name=user autocomplete=username><input type=password name=pw autocomplete=current-password oninput="document.title=this.value.length+\' signs\'"></form>') }).listen(WEB, '127.0.0.1')
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, PATH: bin + ':' + process.env.PATH, TMPDIR: process.env.TMPDIR || '', OPENAI_API_KEY: 'sk-not-for-them' })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')
const call = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }
const source = async n => (await call('vault.sources')).sources?.find(x => x.name === n)

ok('both are found, and locked', (await source('bitwarden'))?.enabled && !(await source('bitwarden')).unlocked && (await source('onepassword'))?.installed && !(await source('onepassword')).unlocked)
let o = await call('vault.list'); ok('nothing of a locked one is listed', o.items?.length === 0, o)
o = await call('vault.unlock', { name: 'bitwarden', password: 'nope-nope' }); ok('a wrong word is refused and not repeated', /unlock failed/.test(o.error) && !o.error.includes('nope-nope'), o)
ok('no word', !!(await call('vault.unlock', { name: 'bitwarden', password: '' })).error); ok('no such manager', !!(await call('vault.unlock', { name: 'x', password: 'y' })).error)
o = await call('vault.unlock', { name: 'bitwarden', password: MASTER }); ok('unlocked', o.unlocked === true, o)
o = await call('vault.list'); const it = o.items?.find(x => x.id === 'bw:aa-1')
ok('its login is in the list, without the password', it?.label === 'Shop' && it.identifier === 'ada' && !JSON.stringify(o).includes('secret'), o)
ok('notes stay out', !JSON.stringify(o).includes('note-1'))
ok('1Password takes its word on the input', (await call('vault.unlock', { name: 'onepassword', password: MASTER })).unlocked && (await call('vault.list')).items.some(x => x.id === 'op:op1' && x.origin === 'https://bank.example'))
ok('no login of a manager is changed here', !!(await call('vault.remove', { id: 'bw:aa-1' })).error || (await call('vault.list')).items.some(x => x.id === 'bw:aa-1'))

const at = { w: 800, h: 600, scale: 1 }
o = await call('page.open', { url: site, cwd: h.work })
if (/No Chromium/.test(o.error || '')) console.log('no Chromium: filling was not checked'); else {
  await until(async () => (await call('page.frame', { ...at, after: 0 })).title === 'In')
  o = await call('vault.preview.fill', { handle: 'bw:aa-1', target: 'page' }); ok('it is filled into the page', o.success && o.filled_fields === 2 && o.backend === 'bitwarden' && !JSON.stringify(o).includes('secret'), o)
  ok('the page has all of it', !!await until(async () => (await call('page.frame', { ...at, after: 0 })).title === PASS.length + ' signs'))
  o = await call('vault.preview.fill', { handle: 'op:op1', target: 'page' }); ok('not into another website', !!o.error || o.success === false, o)
  // The agent's tool: a list, and the word stays hidden when a tool reads the page
  const sid = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id, from = c.events.length
  const py = code => ['browser_exec', { code }]
  await c.call('prompt.submit', { session_id: sid, text: `{{${JSON.stringify({ steps: [[py(`new_tab('${site}'); wait_for_load()`)], [['browser_vault', { action: 'list' }]], [['browser_vault', { action: 'fill', handle: 'bw:aa-1' }]], [py(`print(js('document.querySelector("[type=password]").value'))`)], [['browser_vault', { action: 'unlock', backend: 'bitwarden' }]]], final: 'done' }).slice(1, -1)}}}` })
  c.onask = q => c.send(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: { choice: 'once' } }))
  const answers = setInterval(() => { for (const e of c.events.splice(from).concat()) { c.events.push(e); if (e.type === 'approval.request' && !e.done) { e.done = true; c.call('approval.respond', { session_id: sid, choice: 'once', request_id: e.payload.request_id }).catch(() => {}) } } }, 100)
  await c.turn(sid, from); clearInterval(answers)
  const r = c.events.slice(from).filter(e => e.type === 'tool.complete').map(e => e.payload), all = JSON.stringify(c.events.slice(from))
  ok('the agent sees the entry', JSON.stringify(r[1]).includes('bw:aa-1'), r[1]); ok('and has it filled in', JSON.stringify(r[2]).includes('filled'), r[2])
  ok('and never reads the password', !all.includes('secret') && JSON.stringify(r[3]).includes('hidden'), r[3]); ok('it is open already', JSON.stringify(r[4]).includes('already_unlocked'), r[4])
}
await call('vault.lock', { name: 'bitwarden' }); ok('locked again', !(await source('bitwarden')).unlocked && (await source('onepassword')).unlocked && !(await call('vault.list')).items.some(x => x.id.startsWith('bw:')))
await call('vault.source.set', { name: 'onepassword', enabled: false }); ok('switched off', !(await source('onepassword')).enabled && !(await call('vault.list')).items.some(x => x.id.startsWith('op:')) && !!(await call('vault.unlock', { name: 'onepassword', password: MASTER })).error)
await call('vault.source.set', { name: 'onepassword', enabled: true }); ok('and on, still locked', (await source('onepassword')).enabled && !(await source('onepassword')).unlocked)
const calls = fs.readFileSync(log, 'utf8'); ok('no word on a command line, no other key in their environment', !calls.includes(MASTER) && !calls.includes('nope') && !calls.includes('OPENAI') && !/bw .*env:[^\n]*OP_/.test(calls))
await call('page.close'); s.kill(); await s.gone
const left = []; const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (p !== bin && !p.includes('/browser')) walk(p) } else if (/correct horse|bwkey1|opkey1|pw \\*"secret/.test(fs.readFileSync(p, 'latin1'))) left.push(p) } }; walk(h.dir)
ok('nothing of it is on the disk', !left.length, left); web.close(); fs.rmSync(h.dir, { recursive: true, force: true }); done()
