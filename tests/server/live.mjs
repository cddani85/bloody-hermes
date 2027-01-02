// A chat from outside its turn: the queue, questions, hand-off to a platform, history, export, checkouts, subagents.
import { model, home, start, until, sleep, socket, ok, done, seen, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'
const MP = PORT + 9, TOKEN = 'test-token-0123456789'
await model(MP)
const posts = []; let refuse = false
http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { if (q.method === 'POST') posts.push({ url: q.url, b }); r.statusCode = refuse ? 403 : 200; r.end('{"id":"m1"}') }) }).listen(PORT + 8, '127.0.0.1')
const h = home('live', MP, 'agent:\n  clarify_timeout: 3\n')
const main = path.join(h.dir, 'repo'); fs.mkdirSync(path.join(main, '.git', 'worktrees', 'w1'), { recursive: true }); fs.writeFileSync(path.join(main, '.git', 'HEAD'), 'ref: refs/heads/main\n')
fs.writeFileSync(path.join(main, '.git', 'worktrees', 'w1', 'HEAD'), 'ref: refs/heads/side/job\n'); const tree = path.join(h.dir, 'tree', 'sub'); fs.mkdirSync(tree, { recursive: true }); fs.writeFileSync(path.join(h.dir, 'tree', '.git'), `gitdir: ${main}/.git/worktrees/w1\n`)
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }); const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${l[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); await c.call('client.capabilities', { server_requests: true })
const plan = p => `go {{${JSON.stringify(p).slice(1, -1)}}}`, fails = async (m, p) => { try { await c.call(m, p); return 0 } catch (e) { return e.code } }
const create = (cwd = h.work) => c.call('session.create', { cwd }), starts = sid => c.events.filter(e => e.type === 'message.start' && e.session_id === sid).map(e => e.payload.user_text), ends = sid => c.events.filter(e => e.type === 'message.complete' && e.session_id === sid).length
const slow = plan({ final: 'one two three four five six seven eight nine ten', wait: 400 })
const put = (sid, text, id) => c.call('prompt.submit', { session_id: sid, text, queued: true, submission_id: id })

// The queue.
let { session_id: sid, stored_session_id: key } = await create(tree)
ok('a submission has a ticket', (await put(sid, slow, 'a')).admission_id === 'a'); await until(() => starts(sid).length)
ok('and a queued one', (await put(sid, 'first', 'b')).status === 'queued' && (await put(sid, 'second', 'c')).status === 'queued' && (await put(sid, 'third', 'd')).admission_id === 'd')
const view = async () => { const r = await c.call('session.resume', { session_id: key }); return [r.queue.map(q => `${q.admission_id}=${q.text}`).join(), r.queue_held] }
ok('the queue is told', (await view())[0] === 'b=first,c=second,d=third', await view())
ok('changed ones go to the end', (await c.call('prompt.replace_queued', { session_id: sid, admission_id: 'b', submission_id: 'e', text: 'first, better' })).admission_id === 'e' && (await view())[0] === 'c=second,d=third,e=first, better', await view())
await put(sid, 'never', 'z'); ok('one is taken back', (await c.call('prompt.cancel', { session_id: sid, admission_id: 'z' })).cancelled === 1 && (await view())[0] === 'c=second,d=third,e=first, better')
ok('what is gone is said', await fails('prompt.replace_queued', { session_id: sid, admission_id: 'b', submission_id: 'f', text: 'x' }) === 4007 && await fails('prompt.send_queued_next', { session_id: sid, admission_id: 'a' }) === 4007 && await fails('prompt.replace_queued', { session_id: sid, admission_id: 'd', submission_id: 'e', text: 'x' }) === 4022 && await fails('prompt.steer_queued', { session_id: sid }) === 4002)
ok('one is sent now', (await c.call('prompt.send_queued_next', { session_id: sid, admission_id: 'd' })).status === 'queued' && await until(() => starts(sid)[1] === 'third'), starts(sid))
ok('the others follow', await until(() => ends(sid) === 4, 30000) && starts(sid).slice(2).join('|') === 'second|first, better', starts(sid))
await put(sid, slow, 'g'); await until(() => starts(sid).length === 5); await put(sid, 'later', 'h')
ok('a stop can hold the queue', (await c.call('session.interrupt', { session_id: sid, hold_queue: true })).status === 'interrupted' && await until(() => ends(sid) === 5)); await sleep(400)
ok('then it rests', starts(sid).length === 5 && (await view()).join() === 'h=later,true', await view())
await put(sid, 'between', 'i'); await until(() => ends(sid) === 6); await sleep(300)
ok('a new message goes first, and the queue still rests', starts(sid)[5] === 'between' && starts(sid).length === 6 && (await view())[1] === true, starts(sid))
ok('until the word', (await c.call('prompt.resume_queue', { session_id: sid })).resumed === true && await until(() => starts(sid)[6] === 'later') && await until(() => ends(sid) === 7) && (await view()).join() === ',false')
await put(sid, plan({ steps: [[['terminal', { command: 'sleep 2' }]]], final: 'x' }), 'j'); await until(() => starts(sid).length === 8); await put(sid, 'mind the gap', 'k')
ok('a queued one is given to the run', (await c.call('prompt.steer_queued', { session_id: sid, admission_id: 'k' })).status === 'started' && (await view())[0] === ''); await until(() => ends(sid) === 8, 20000)
ok('which reads it', JSON.stringify(seen.at(-1).body.messages).includes('mind the gap') && starts(sid).length === 8)
await put(sid, slow, 'm'); await until(() => starts(sid).length === 9); await put(sid, 'dropped', 'n'); await c.call('session.interrupt', { session_id: sid }); await until(() => ends(sid) === 9); await sleep(300)
ok('a plain stop drops it', starts(sid).length === 9 && (await view()).join() === ',false')

// Questions.
const q = plan({ steps: [[['clarify', { questions: [{ question: 'Which?', choices: ['red', 'blue'] }] }]]], final: 'ok' })
c.asks = []; await put(sid, q, 'q1'); await until(() => c.asks.length); let id = c.asks[0].id
for (let i = 0; i < 4; i++) { await sleep(1000); ok('awake', (await c.call('clarify.activity', { session_id: sid, request_id: id })).status === 'ok') }
ok('a question waits while it is answered', ends(sid) === 9 && (await c.call('clarify.respond', { session_id: sid, prompt_id: id, execution_generation: 0, answer: 'blue' })).status === 'resolved' && await until(() => ends(sid) === 10) && JSON.stringify(seen.at(-1).body.messages.at(-1)).includes('blue'))
ok('once', (await c.call('clarify.respond', { session_id: sid, prompt_id: id, execution_generation: 0, answer: 'red' })).status === 'already_resolved' && (await c.call('clarify.activity', { session_id: sid, request_id: id })).status === 'expired')
c.asks = []; await put(sid, q, 'q2'); await until(() => c.asks.length); ok('and ends by itself', !!await until(() => ends(sid) === 11, 8000))

// Files and folders.
let r = await c.call('session.worktrees', { session_id: sid }); ok('the checkout of a worktree', r.worktrees.length === 1 && r.worktrees[0].branch === 'side/job' && r.worktrees[0].repo === main && r.worktrees[0].path === path.join(h.dir, 'tree') && r.worktrees[0].subagent_id === null, r)
r = await c.call('session.export', { session_id: key, format: 'markdown' }); ok('a chat as a file', r.format === 'md' && r.filename.endsWith('.md') && !/[^a-z0-9.-]/.test(r.filename) && r.content.includes('mind the gap'), r.filename)
ok('in its formats', JSON.parse((await c.call('session.export', { session_id: sid })).content).messages.length > 5 && (await c.call('session.export', { session_id: sid, format: 'html' })).content.startsWith('<!doctype') && await fails('session.export', { session_id: sid, format: 'exe' }) === 4002 && await fails('session.export', { session_id: 'nope' }) === 4007)
ok('history', (await c.call('prompt.history.add', { text: 'plant beans\nin May' })).remembered && (await c.call('prompt.history.add', { text: 'plant beans\nin May' })).remembered && (await c.call('prompt.history.add', { text: 'use ' + 'sk-ant-' + 'api03-' + 'a1B2'.repeat(12) })).remembered === false && (await c.call('prompt.history.list', {})).entries.join('|') === 'plant beans\nin May')
ok('private', (fs.statSync(path.join(h.dir, '.hermes_history')).mode & 0o77) === 0)

// What subagents did.
await put(sid, plan({ steps: [[['delegate_task', { tasks: [{ goal: 'count to ten' }] }]]], final: 'x' }), 's'); await until(() => ends(sid) >= 12, 20000); await until(async () => (await c.call('session.subagents', { session_id: key })).subagents[0]?.status === 'completed', 20000)
await c.call('session.close', { session_id: sid }); r = await c.call('session.subagents', { session_id: key }); const kid = r.subagents[0]
ok('of a closed chat too', r.subagents.length === 1 && kid.goal === 'count to ten' && kid.status === 'completed' && kid.words, r)
r = await c.call('session.subagents', { session_id: key, subagent_id: kid.subagent_id }); ok('word for word', r.messages.length >= 2 && JSON.stringify(r.messages).includes('count to ten'), r)
ok('not those of others', await fails('session.subagents', { session_id: key, subagent_id: key }) === 4007)

// Hand-off.
;({ session_id: sid, stored_session_id: key } = await create()); const hand = platform => c.call('handoff.request', { session_id: sid, platform }), no = platform => fails('handoff.request', { session_id: sid, platform })
ok('needs a platform', await no('') === 4023 && await no('pigeon') === 4024 && await no('ntfy') === 4025)
fs.writeFileSync(path.join(h.dir, '.env'), `NTFY_TOPIC=beans\nNTFY_SERVER_URL=http://127.0.0.1:${PORT + 8}\n`); ok('and a home', await no('ntfy') === 4026)
fs.appendFileSync(path.join(h.dir, '.env'), 'NTFY_HOME_CHANNEL=beans\n'); ok('and words', await no('ntfy') === 4009)
await put(sid, plan({ final: 'Sow them in May.' }), 'x'); await until(() => ends(sid) === 1)
refuse = true; r = await hand('ntfy'); const st = () => c.call('handoff.state', { session_id: sid }); ok('a failure is said', (await st()).state === 'failed' && (await st()).error, await st())
refuse = false; posts.length = 0; r = await hand('ntfy'); ok('handed over', r.queued && r.session_key === key && r.gateway_running === false && (await st()).state === 'completed' && posts.length === 1 && posts[0].url === '/beans' && posts[0].b.includes('Sow them in May.'), [r, posts, await st()])
ok('nothing to give up', (await c.call('handoff.fail', { session_id: sid, error: 'x' })).failed === false && (await st()).state === 'completed')
await put(sid, 'still here', 'y'); await until(() => ends(sid) === 2); ok('this window goes on with the same history', JSON.stringify(seen.at(-1).body.messages).includes('Sow them in May.'))
done()
