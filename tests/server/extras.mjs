// Link cards, file tickets and pieces of sound, pictures of image services, pages of a PDF, and the
// state of computer use. GitHub, Linear, `gh`, poppler and cua-driver are stand-ins.
import { model, home, start, until, socket, ok, done, PORT } from './lib.mjs'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 3, HUB = PORT + 4, TOKEN = 'test-token-0123456789'
const m = await model(MP), h = home('extras', MP), bin = path.join(h.dir, 'bin'); fs.mkdirSync(bin)
const asked = []
const hub = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => {
  asked.push({ url: q.url, auth: q.headers.authorization || '', body: b }); const say = (o, code = 200) => { r.statusCode = code; r.end(JSON.stringify(o)) }
  if (q.url === '/repos/acme/app/pulls/7') return q.headers.authorization ? say({ message: 'Bad credentials' }, 401) : say({ title: 'Fix <b>it</b>', state: 'open', draft: true, html_url: 'https://github.com/acme/app/pull/7', user: { login: 'ada' }, head: { ref: 'fix' }, base: { ref: 'main', repo: { full_name: 'acme/app', private: false } }, additions: 3, deletions: 1, changed_files: 2, body: '## Why\n**Because** `x`' })
  if (q.url === '/linear') return JSON.parse(b).variables.id === 'ENG-4' ? say({ data: { organization: { urlKey: 'acme' }, issue: { identifier: 'ENG-4', title: 'Slow start', priority: 1, state: { name: 'Doing', type: 'started', color: '#ff0000' }, team: { key: 'ENG', name: 'Engine' }, labels: { nodes: [{ name: 'perf', color: 'red' }] }, url: 'https://linear.app/acme/issue/ENG-4' } } }) : say({ errors: [{ message: 'Entity not found' }] })
  say({ message: 'Not Found' }, 404) }) }).listen(HUB, '127.0.0.1')
const prog = (name, body) => fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\nconst fs=require('fs'),a=process.argv.slice(2);${body}`, { mode: 0o755 })
prog('pdftoppm', `const [f,l]=[+a[4],+a[6]],p=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');for(let i=f;i<=Math.min(l,3);i++)fs.writeFileSync(a[8]+'-'+i+'.png',p)`)
prog('pdfinfo', `console.log('Title: x\\nPages:          3')`)
prog('cua-driver', `if(a[0]==='--version')console.log('cua-driver 9.9');else console.log(JSON.stringify({ok:false,probes:[{label:'Display',status:'fail',message:'no display',path:'/secret'}]}))`)
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN, PATH: bin + ':/usr/bin:/bin', GITHUB_API_URL: `http://127.0.0.1:${HUB}`, LINEAR_API_URL: `http://127.0.0.1:${HUB}/linear`, GITHUB_TOKEN: 'gh-key', LINEAR_API_KEY: 'lin_api_key' })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!line) { console.log(s.out, s.err); process.exit(1) }
const U = `http://127.0.0.1:${line[1]}`, H = { 'x-hermes-session-token': TOKEN }
const get = async (p, o = {}) => { const r = await fetch(U + p, { headers: H, ...o }); const t = await r.text(); let j; try { j = JSON.parse(t) } catch { j = t } return { s: r.status, j, h: r.headers, t } }
const post = (p, b) => get(p, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify(b) })

let r = await get('/api/git/github-pr?owner=acme&repo=app&number=7')
ok('a pull request', r.s === 200 && r.j.state === 'draft' && r.j.author === 'ada' && r.j.bodyExcerpt === 'Because x' && r.j.changedFiles === 2, r)
ok('a refused key: asked again without one', asked.length === 2 && asked[0].auth === 'Bearer gh-key' && asked[1].auth === '')
await get('/api/git/github-pr?owner=acme&repo=app&number=7'); ok('the answer is kept', asked.length === 2)
ok('an unknown one', (await get('/api/git/github-pr?owner=acme&repo=app&number=8')).s === 404)
for (const q of ['owner=..&repo=app&number=7', 'owner=acme&repo=..&number=7', 'owner=acme&repo=a%2Fb&number=7', 'owner=acme&repo=app&number=7x', '']) ok('refused: ' + q, (await get('/api/git/github-pr?' + q)).s === 400)
r = await get('/api/linear/issue?workspace=acme&identifier=eng-4'.replace('eng', 'ENG')); ok('an issue', r.s === 200 && r.j.stateType === 'started' && r.j.priorityLabel === 'Urgent' && r.j.labels[0].name === 'perf' && r.j.labels[0].color === '' && asked.at(-1).auth === 'lin_api_key', r)
ok('of another workspace', (await get('/api/linear/issue?workspace=other&identifier=ENG-4')).s === 404); ok('an unknown issue', (await get('/api/linear/issue?workspace=acme&identifier=ENG-5')).s === 404)
ok('not without the token', (await fetch(U + '/api/linear/issue?workspace=acme&identifier=ENG-4')).status === 401)

const clip = path.join(h.work, 'a clip.mp3'), q = encodeURIComponent(clip); fs.writeFileSync(clip, Buffer.alloc(9_000_000, 7)); fs.writeFileSync(path.join(h.work, '.env'), 'X=1'); fs.writeFileSync(path.join(h.work, 'x.txt'), 'hi')
r = await get('/api/files/stream?path=' + q, { headers: { ...H, range: 'bytes=10-19' } }); ok('a piece', r.s === 206 && r.t.length === 10 && r.h.get('content-range') === 'bytes 10-19/9000000' && r.h.get('content-type') === 'audio/mpeg', [r.s, r.h.get('content-range')])
r = await get('/api/files/stream?path=' + q); ok('a large one comes in parts', r.s === 206 && r.h.get('content-range') === 'bytes 0-7999999/9000000')
ok('past the end', (await get('/api/files/stream?path=' + q, { headers: { ...H, range: 'bytes=9000000-' } })).s === 416); ok('only sound and film', (await get('/api/files/stream?path=' + encodeURIComponent(path.join(h.work, 'x.txt')))).s === 415)
let t = (await post('/api/files/ticket', { route: 'stream', path: clip })).j.ticket; const open = (p, o) => fetch(U + p, o)
ok('a ticket opens it without the token', !!t && (await open(`/api/files/stream?path=${q}&ticket=${t}`, { headers: { range: 'bytes=0-3' } })).status === 206 && (await open(`/api/files/stream?path=${q}&ticket=${t}`, { method: 'HEAD' })).status === 206)
ok('and nothing else', (await open(`/api/files/stream?path=${encodeURIComponent('/etc/x.mp3')}&ticket=${t}`)).status === 401 && (await open(`/api/fs/download?path=${q}&ticket=${t}`)).status === 401 && (await open(`/api/config?ticket=${t}`)).status === 401 && (await open(`/api/files/stream?path=${q}&ticket=${t}`, { method: 'POST' })).status === 401)
const txt = encodeURIComponent(path.join(h.work, 'x.txt')); t = (await post('/api/files/ticket', { route: 'download', path: path.join(h.work, 'x.txt') })).j.ticket; const codes = []; for (let i = 0; i < 4; i++) codes.push((await open(`/api/fs/download?path=${txt}&ticket=${t}`)).status); ok('a download three times', codes.join() === '200,200,200,401', codes)
t = (await post('/api/files/ticket', { route: 'download', path: path.join(h.work, 'x.txt') })).j.ticket; fs.rmSync(path.join(h.work, 'x.txt')); fs.symlinkSync(path.join(h.work, '.env'), path.join(h.work, 'x.txt')); ok('not when the file was swapped', (await open(`/api/fs/download?path=${txt}&ticket=${t}`)).status === 403)
ok('no ticket for a secret', (await post('/api/files/ticket', { route: 'download', path: path.join(h.work, '.env') })).s === 403 && (await post('/api/files/ticket', { route: 'download', path: path.join(h.dir, 'config.yaml') })).s === 403); ok('nor for another route', (await post('/api/files/ticket', { route: 'config', path: clip })).s === 422)
for (const [u, code] of [['https://evil.example/a.png', 403], ['http://127.0.0.1:1/a.png', 403], ['file:///etc/passwd', 400], ['', 400], ['https://fal.media/a.exe', 415], ['https://fal.media@evil.example/a.png', 403]]) { r = await get('/api/media/proxy?url=' + encodeURIComponent(u)); ok('picture service: ' + u, r.s === code || code === 403 && r.s === 400, r) }

r = await get('/api/tools/computer-use/status'); ok('computer use: its state', r.j.installed && r.j.version === 'cua-driver 9.9' && r.j.ready === false && r.j.checks[0].message === 'no display' && !r.t.includes('/secret'), r)
if (process.platform === 'linux') ok('the question is for macOS', (await post('/api/tools/computer-use/permissions/grant', {})).s === 400)

const c = await socket(`ws://127.0.0.1:${line[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); const sid = (await c.call('session.create', { cwd: h.work, source: 'desktop' })).session_id
const call = async (n, p) => { try { return await c.call(n, { session_id: sid, ...p }) } catch (e) { return { error: e.message, code: e.code } } }
fs.writeFileSync(path.join(h.work, 'doc.pdf'), '%PDF-1.4 x'); let o = await call('pdf.attach', { path: 'doc.pdf' }); ok('a PDF goes as pictures', o.pages_attached === 3 && o.pages[1].page === 2 && o.count === 3 && o.text === '[User attached PDF: doc.pdf (3 page(s))]', o)
o = await call('pdf.attach', { content_base64: Buffer.from('%PDF-1.4 y').toString('base64'), filename: 'up.pdf', first_page: 2, last_page: 2 }); ok('some pages of an upload', o.pages_attached === 1 && o.pages[0].page === 2 && /pages 2-2 of 3/.test(o.text), o)
for (const [p, code] of [[{}, 4015], [{ path: 'no.pdf' }, 4016], [{ path: 'a clip.mp3' }, 4016], [{ path: 'doc.pdf', first_page: 0 }, 4015], [{ path: 'doc.pdf', last_page: 99 }, 4019], [{ content_base64: 'aGVsbG8gd29ybGQ=' }, 4017]]) { o = await call('pdf.attach', p); ok('refused: ' + JSON.stringify(p), o.code === code, o) }
ok('the chat that opened a pull request', JSON.stringify((await post('/api/profiles/sessions/pull-requests', { ids: [sid] })).j.pull_requests) === '{}')
const from = c.events.length; await c.call('prompt.submit', { session_id: sid, text: `{{${JSON.stringify({ steps: [[['terminal', { command: 'echo https://github.com/acme/app/pull/7' }]]], final: 'done' }).slice(1, -1)}}}` }); await c.turn(sid, from)
const key = (await get('/api/sessions')).j.sessions[0].id; r = await post('/api/profiles/sessions/pull-requests', { ids: [key] }); ok('is found', r.j.pull_requests[key]?.number === 7 && r.j.scanned[0] === key, r)
s.kill(); await s.gone; hub.close(); fs.rmSync(h.dir, { recursive: true, force: true }); done()
