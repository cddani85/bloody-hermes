// The browser tools with a real Chromium: as the user with a copy of their profile, Lightpanda's place
// (Chromium behind its command line), Camofox's server (a stand-in), and ports instead of Unix sockets.
// CHROMIUM names the program; PORT is the first of four ports.
import http from 'node:http'; import fs from 'node:fs'; import { spawn, execFileSync } from 'node:child_process'
import { PORT, model, home, start, ok, done, seen, until, sleep } from './lib.mjs'
const CHROME = process.env.CHROMIUM || '/opt/pw-browsers/chromium', SITE = `http://127.0.0.1:${PORT + 1}`
const COOKIE = 'tok3nOfTheUser1234567890', OPEN = 'pla1nCookieOfTheUser', WORD = 'hunter2-is-secret'
await model(PORT)
http.createServer((q, r) => {
  if (q.url === '/login') { r.setHeader('set-cookie', [`sid=${COOKIE}; Max-Age=9999999; HttpOnly`, `open=${OPEN}; Max-Age=9999999`, 'lang=en-US; Max-Age=99999']); return r.end('in') }
  if (q.url === '/file') { r.writeHead(200, { 'content-disposition': 'attachment; filename=report.txt', 'content-type': 'text/plain' }); return r.end('the report') }
  r.setHeader('content-type', 'text/html')
  r.end(`<title>Site</title><p>${(q.headers.cookie || '').includes(COOKIE) ? 'Welcome back' : 'Signed out'}</p><input type=password value="${WORD}"><a href=/file>get</a>`)
}).listen(PORT + 1, '127.0.0.1')
const turn = async (h, steps, env) => {
  const n = seen.length, p = start(h, ['-z', `{{"steps":${JSON.stringify(steps)},"final":"done"}}`], env); await p.gone
  return seen.slice(n).at(-1).body.messages.filter(m => m.role === 'tool').map(m => m.content).concat(p.err)
}
const exec = (code, more = {}) => [['browser_exec', { code, ...more }]]
const page = [`new_tab('${SITE}/')`, 'wait_for_load()', 'print(js("document.body.innerText"))'].join('\n')

// ---- the user's own profile ----
const h = home('browser', PORT, 'browser:\n  real_profile_browser: chrome\n'), bin = h.dir + '/bin', conf = h.dir + '/conf', mine = conf + '/google-chrome'
fs.mkdirSync(bin); fs.mkdirSync(mine, { recursive: true })
fs.writeFileSync(bin + '/google-chrome', `#!/bin/sh\nexec ${CHROME} "$@"\n`, { mode: 0o755 })
const env = { PATH: bin + ':' + process.env.PATH, XDG_CONFIG_HOME: conf }
const first = spawn(CHROME, ['--headless=new', '--no-sandbox', `--user-data-dir=${mine}`, '--remote-debugging-port=0', '--no-first-run', SITE + '/login'], { stdio: 'ignore' })
await until(() => fs.existsSync(mine + '/Default/Cookies') || fs.existsSync(mine + '/Default/Network/Cookies'), 30000); await sleep(35000 * (process.env.QUICK ? 0 : 1)); first.kill('SIGTERM'); await new Promise(r => first.on('exit', r))
const cli = async (...a) => { const p = start(h, ['browser', ...a], env); await p.gone; return p }
let p = await cli('profiles'); ok('the profiles are listed', /chrome {2}\(Google Chrome\).*active/.test(p.out) && p.out.includes('Default') && p.out.includes('is off'), p)
p = await cli('profile', 'on'); ok('nobody but a person turns it on', p.code === 1 && /your word/.test(p.err), p)
let out = await turn(h, [exec(page)], env); ok('off: a clean browser', out[0].includes('Signed out') && !fs.existsSync(h.dir + '/browser-profile'), out)
p = await cli('profile', 'on', '--yes'); ok('on', p.code === 0, p)
p = await cli('status'); ok('status says whose', /as you, a copy of "Default" of Google Chrome/.test(p.out), p.out)
out = await turn(h, [exec(page + `\nprint(js("document.cookie"))\nprint(js("document.querySelector('input').value"))\nprint(js("[...document.cookie].join('')"))\nprint(cdp('Runtime.evaluate', expression="document.cookie"))`),
  exec("print(cdp('Network.getAllCookies'))"), exec("print(cdp('Storage.getCookies'))"), exec("goto_url('chrome://settings/passwords')"), exec(`goto_url('file:///etc/passwd')`),
  exec(`js("document.querySelector('a').click()")\nf = wait_for_download()\nprint(f, open(f).read())\nprint(json.dumps(drain_events())[:200000])`), exec(page, { local: true })], env)
ok('signed in as the user', out[0].includes('Welcome back'), out[0])
ok('no cookie and no password in any answer', !seen.some(s => JSON.stringify(s.body).match(new RegExp(`${COOKIE}|${OPEN}|${WORD}`))) && out[0].includes("hidden: the user's sign-in"), out[0])
ok('cookie commands are refused', /could show cookies/.test(out[1]) && /could show cookies/.test(out[2]), out.slice(1, 3))
ok("the browser's own pages and files stay closed", /own pages stay closed/.test(out[3]) && /may not open local files/.test(out[4]), out.slice(3, 5))
ok('a download arrives', /report\.txt the report/.test(out[5]), out[5]); ok('the offer to act as the user', JSON.stringify(seen.at(-1).body.tools).includes("user's own local browser") && out[6].includes('Welcome back'))
ok('no log holds them', !fs.readdirSync(h.dir + '/browser').some(f => fs.statSync(h.dir + '/browser/' + f).isFile() && fs.readFileSync(h.dir + '/browser/' + f, 'latin1').includes(COOKIE)))
ok('the browser ended with the session', !fs.existsSync(h.dir + '/browser/real.run') && !execFileSync('ps', ['-axww', '-o', 'command=']).toString().includes(h.dir + '/browser-profile'))
ok('the copy is private', (fs.statSync(h.dir + '/browser-profile').mode & 0o77) === 0)
// Two sessions at once share the one browser; the first to leave does not take it along.
const two = await Promise.all([turn(h, [exec(page), exec('time.sleep(6)\n' + page)], env), turn(h, [exec(page)], env)])
ok('two sessions share it', two[0][0].includes('Welcome back') && two[0][1].includes('Welcome back') && two[1][0].includes('Welcome back'), two)
p = await cli('profile', 'use', 'chrome', 'Profile 9'); ok('an unknown profile is refused', p.code === 1 && /Profile 9/.test(p.err), p)
fs.writeFileSync(h.dir + '/config.yaml', fs.readFileSync(h.dir + '/config.yaml', 'utf8').replace('real_profile_browser: chrome', 'real_profile_browser: edge'))
out = await turn(h, [exec(page)], env); ok('never another identity', out[0].includes('Signed out') && /real_profile_unavailable.*Microsoft Edge/.test(out[0]), out[0])
p = await cli('profile', 'off'); ok('off deletes the copies', p.code === 0 && !fs.existsSync(h.dir + '/browser-profile'), p)

// ---- a browser the user connected ----
const live = spawn(CHROME, ['--headless=new', '--no-sandbox', `--user-data-dir=${h.dir}/live`, `--remote-debugging-port=${PORT + 3}`, '--no-first-run', SITE + '/login'], { stdio: 'ignore' })
await until(() => fetch(`http://127.0.0.1:${PORT + 3}/json/version`).then(r => r.ok, () => false), 20000); await sleep(1000)
fs.appendFileSync(h.dir + '/config.yaml', 'security:\n  allow_private_urls: true\n')
p = await cli('connect', `http://127.0.0.1:${PORT + 3}`); ok('connected', p.code === 0, p)
out = await turn(h, [exec(page + `\nprint(js("document.cookie"))`), exec("cdp('Browser.close')")], env)
ok('attached: signed in, nothing shown', out[0].includes('Welcome back') && !out[0].includes(OPEN) && /user's browser/.test(out[1]), out)
const left = await fetch(`http://127.0.0.1:${PORT + 3}/json/list`).then(r => r.json()); ok('attached: theirs goes on', left.filter(t => t.type === 'page').length === 1, left); await cli('disconnect'); live.kill()

// ---- ports instead of sockets ----
out = await turn(h, [exec(page)], { ...env, BHERMES_LOCAL_PORTS: '1' }); ok('over a port', out[0].includes('Signed out'), out[0])

// ---- Lightpanda ----
fs.writeFileSync(h.dir + '/config.yaml', fs.readFileSync(h.dir + '/config.yaml', 'utf8').replace('browser:\n', 'browser:\n  engine: lightpanda\n'))
out = await turn(h, [exec(page)], env); ok('no lightpanda: says so', /no lightpanda binary was found/.test(out[0]), out[0])
fs.writeFileSync(bin + '/lightpanda', `#!/bin/sh\necho "$@" >> ${h.dir}/panda.txt\n[ "$1" = help ] && { echo --http-cache-dir; exit; }\nexec ${CHROME} --headless=new --no-sandbox --user-data-dir=${h.dir}/panda --remote-debugging-port=$5\n`, { mode: 0o755 })
out = await turn(h, [exec(page), exec(page)], env)
ok('lightpanda serves', out[0].includes('Signed out') && out[1].includes('Signed out') && /serve --host 127.0.0.1 --port \d+ --http-cache-dir/.test(fs.readFileSync(h.dir + '/panda.txt', 'utf8')), out)
ok('lightpanda is told apart', JSON.stringify(seen.at(-1).body.tools).includes('The local engine is Lightpanda'))

// ---- Camofox ----
const fox = []; let tabs = 0
http.createServer((q, r) => { const b = []; q.on('data', d => b.push(d)); q.on('end', () => {
  const j = b.length ? JSON.parse(Buffer.concat(b)) : {}, say = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)) }
  fox.push([q.method, q.url, j, q.headers.authorization]); const u = q.url.split('?')[0]
  if (u === '/tabs') return say({ tabId: 't' + ++tabs, url: j.url, title: 'Fox' })
  if (u.endsWith('/snapshot')) return say({ url: 'x', snapshot: `- textbox "Password" [e1]: ${WORD}\n- button "Go" [e2]`, refsCount: 2 })
  if (u.endsWith('/evaluate')) return say({ ok: true, result: j.expression === 'document.cookie' ? 'a=' + OPEN : j.expression.includes('password') ? [WORD] : 'got ' + OPEN })
  if (u.endsWith('/screenshot')) { r.writeHead(200, { 'content-type': 'image/png' }); return r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')) }
  say({ ok: true, url: 'http://127.0.0.1/' })
}) }).listen(PORT + 2, '127.0.0.1')
const fe = { ...env, CAMOFOX_URL: `http://127.0.0.1:${PORT + 2}`, CAMOFOX_API_KEY: 'fox-key' }
fs.mkdirSync(h.dir + '/.camofox/cookies', { recursive: true }); fs.writeFileSync(h.dir + '/.camofox/cookies/c.txt', `.a.com\tTRUE\t/\tTRUE\t1999999999\tsid\t${COOKIE}\n`)
out = await turn(h, [[['browser_click', { ref: '@e1' }]], [['browser_navigate', { url: 'http://127.0.0.1:1/x' }]], [['browser_click', { ref: '@e2' }]], [['browser_type', { ref: 'e1', text: 'hi' }]], [['browser_console', { expression: 'x' }]], [['browser_vision', { question: 'what' }]], [['browser_navigate', { url: 'http://169.254.169.254/' }]], [['browser_import_cookies', { cookies_path: 'c.txt' }]]], fe)
const names = seen.at(-1).body.tools.map(t => t.function.name)
ok('camofox takes the place of browser_exec', names.includes('browser_navigate') && !names.includes('browser_exec'), names)
ok('camofox: first a page', /browser_navigate first/.test(out[0]) && out[1].includes('@') === false && out[1].includes('Go'), out.slice(0, 2)); ok('camofox hides what it must', !out.join('').includes(WORD) && !out.join('').includes(OPEN), out)
ok('camofox clicks and types', fox.some(f => f[1] === '/tabs/t1/click' && f[2].ref === 'e2' && f[3] === 'Bearer fox-key') && fox.some(f => f[1] === '/tabs/t1/type' && f[2].text === 'hi'))
ok('camofox looks', JSON.stringify(seen.at(-1).body.messages).includes('data:image/'), out[5]); ok('camofox: no metadata', /metadata/.test(out[6]), out[6]); ok('cookies need a yes', /did not allow/.test(out[7]) && !fox.some(f => f[1].endsWith('/cookies')), out[7])
ok('camofox is closed at the end', fox.at(-1)[0] === 'DELETE' && fox.at(-1)[1].startsWith('/sessions/bhermes_'), fox.at(-1))
const yolo = start(h, ['--yolo', '-z', '{{"steps":[[["browser_import_cookies",{"cookies_path":"c.txt"}],["browser_import_cookies",{"cookies_path":"../../config.yaml"}]]],"final":"x"}}'], fe); await yolo.gone
ok('with the yes they go in, unseen', fox.some(f => f[1].endsWith('/cookies') && f[2].cookies[0].value === COOKIE) && !JSON.stringify(seen.at(-1).body).includes(COOKIE) && JSON.stringify(seen.at(-1).body).includes('must be in the cookie folder'), seen.at(-1).body.messages)
fs.rmSync(h.dir, { recursive: true, force: true }); done()
