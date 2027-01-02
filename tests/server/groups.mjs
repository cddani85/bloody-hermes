// Group chats: several agents and the person in one room, run by the server itself.
import { model, home, start, until, socket, ok, done, sleep, seen, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'
const MP = PORT + 7, TOKEN = 'test-token-0123456789'
await model(MP); const h = home('groups', MP, 'hosted_rooms:\n  discussion:\n    max_messages: 4\n')
for (const n of ['ada', 'bob']) { const d = path.join(h.dir, 'profiles', n); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(path.join(h.dir, 'config.yaml'), path.join(d, 'config.yaml')); fs.writeFileSync(path.join(d, 'profile.yaml'), `description: ${n} does ${n} things\n`) }
const serve = async () => { const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }); const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out, s.err); process.exit(1) } const c = await socket(`ws://127.0.0.1:${l[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); c.ask = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }; return [s, c] }
let [s, c] = await serve()
const plan = o => `{{${JSON.stringify(o).slice(1, -1)}}}`
const M = (...a) => a.map(([id, p, t]) => ({ member_id: id, profile: p, handle: p === 'default' ? 'cleo' : p, display_name: p.toUpperCase(), ...t }))
const mem = M(['a', 'ada'], ['b', 'bob'], ['c', 'default'])
const log = async (r, more) => (await c.ask('groups.log', { room_id: r, ...more })).events ?? []
const quiet = async (r, n = 1) => until(async () => { const e = await log(r); const u = e.filter(x => x.kind === 'message.user').length; return e.filter(x => x.kind === 'room.activity').length >= n && e }, 20000)

const caps = await c.ask('groups.capabilities')
ok('what it can do', caps.driver && caps.protocol_version === 2 && caps.methods.length === 28 && caps.seatable_profiles.includes('ada') && caps.seatable_profiles.includes('default'), caps)
ok('no room yet', (await c.ask('groups.list')).rooms?.length === 0)
const made = await c.ask('groups.create', { room_id: 'r1', name: 'Plan', members: mem })
ok('made', made.room?.latest_seq === 1 && made.room.members.length === 3 && made.room.members[0].target.kind === 'local', made)
ok('made once', (await c.ask('groups.create', { room_id: 'r1', name: 'Plan', members: mem })).room?.idempotent && (await c.ask('groups.create', { room_id: 'r1', name: 'Other', members: mem })).code === 4110)
for (const [w, m] of [['one', mem.slice(0, 1)], ['twice the same', [mem[0], mem[0]]], ['gone', M(['a', 'ada'], ['x', 'nobody'])], ['none', null]]) ok('refused: ' + w, (await c.ask('groups.create', { room_id: 'rx', name: 'X', members: m })).code === 4110)
ok('refused: a bad id', (await c.ask('groups.create', { room_id: '../x', name: 'X', members: mem })).code === 4110 && (await c.ask('groups.state', { room_id: 'no' })).code === 4114)

// A round: everybody is asked once, one after the other, and each sees what was said before.
const n0 = c.events.length
const sent = await c.ask('groups.send', { room_id: 'r1', event_id: 'm1', payload: { text: 'hello all ' + plan({ final: 'I am here' }) } })
ok('sent', sent.accepted && sent.event.kind === 'message.user' && sent.event.seq === 2 && sent.client_event_id === 'm1', sent)
ok('sent once', (await c.ask('groups.send', { room_id: 'r1', event_id: 'm1', payload: { text: 'hello all ' + plan({ final: 'I am here' }) } })).event?.idempotent && (await c.ask('groups.send', { room_id: 'r1', event_id: 'm1', payload: { text: 'other' } })).code === 4111)
let e = await quiet('r1')
const said = e => e.filter(x => x.kind === 'message.member').map(x => x.actor.handle + ': ' + x.payload.text)
ok('everybody answered once, in order', e && said(e).join('|') === 'ada: I am here|bob: I am here|cleo: I am here', e && said(e))
ok('and then silence', e?.at(-1).payload.status === 'settled' && e.at(-1).payload.reason_code === 'silent_round', e?.at(-1))
ok('each turn is in the log', ['turn.started', 'turn.settled'].every(k => e.filter(x => x.kind === k).length === 3) && e.every((x, i) => x.seq === i + 1))
const last = seen.at(-1).body.messages, user = last.filter(m => m.role === 'user').map(m => m.content).join()
ok('the third saw the other two', user.includes('You are @cleo, one participant with @ada, @bob and the user.') && user.includes('@ada: I am here') && user.includes('@bob: I am here'), user.slice(0, 900))
ok('the viewers hear of it', c.events.slice(n0).filter(x => x.type === 'groups.changed' && x.payload.room_id === 'r1').length >= 3)
ok('its sessions are in no list', !(await c.ask('session.list', {})).sessions.some(x => x.source === 'group'))

// Naming one; a tool with a question; silence of one who was named.
fs.writeFileSync(path.join(h.work, 'x'), '')
await c.ask('groups.send', { room_id: 'r1', event_id: 'm2', payload: { text: '@bob clean up ' + plan({ steps: [[['terminal', { command: 'rm -rf /tmp/q_no_such_dir' }]]], final: 'cleaned' }) } })
const waits = await until(async () => { const x = await c.ask('groups.state', { room_id: 'r1' }); return x.driver_status?.pending_actions[0] && x.driver_status }, 15000)
const act = waits?.pending_actions[0]
ok('a risky command waits for the person', act?.kind === 'approval' && act.member_id === 'b' && act.command.includes('rm -rf') && waits.working && waits.member_activity[0].tool === 'terminal' && waits.member_activity[0].status === 'waiting', waits)
ok('not for a wrong answer', (await c.ask('groups.approve', { room_id: 'r1', member_id: 'b', task_id: act.task_id, execution_generation: 1, choice: 'always', request_id: act.request_id })).code === 4127 && (await c.ask('groups.approve', { room_id: 'r1', member_id: 'a', task_id: act.task_id, execution_generation: 1, choice: 'once', request_id: act.request_id })).code === 4127)
ok('members stay while one works', (await c.ask('groups.members.update', { room_id: 'r1', event_id: 'mu0', expected_revision: 1, members: mem.slice(0, 2) })).code === 4129)
ok('allowed once', (await c.ask('groups.approve', { room_id: 'r1', member_id: 'b', task_id: act.task_id, execution_generation: 1, choice: 'once', request_id: act.request_id })).approved)
e = await quiet('r1', 2)
ok('only the one named answers', said(e).slice(3).join() === 'bob: cleaned', said(e))
ok('what it used is noted', e.find(x => x.kind === 'turn.tools')?.payload.tools[0].name === 'terminal', e.filter(x => x.kind === 'turn.tools'))
await c.ask('groups.send', { room_id: 'r1', event_id: 'm3', payload: { text: '@ada ' + plan({ final: '(pass)' }) } }); e = await quiet('r1', 3)
ok('a named one may not stay silent', e.find(x => x.kind === 'turn.failed')?.payload.error.includes('@ada was directly addressed'), e.slice(-4))

// A discussion that goes on until its budget is used up, and the person who lets it go on.
await c.ask('groups.send', { room_id: 'r1', event_id: 'm4', payload: { text: 'argue ' + plan({ final: 'no @ada @bob @cleo' }) } }); e = await quiet('r1', 4)
const stop = e.at(-1).payload
ok('paused after four messages', stop.status === 'bounded' && stop.reason_code === 'max_messages' && said(e).length === 8, [stop, said(e).length])
ok('goes on when asked', (await c.ask('groups.continue', { room_id: 'r1', discussion_event_id: stop.discussion_event_id })).continued)
e = await quiet('r1', 5); ok('with a second budget', said(e).length === 12 && e.at(-1).payload.status === 'bounded', said(e).length)
ok('not one that ended by itself', (await c.ask('groups.continue', { room_id: 'r1', discussion_event_id: sent.event.event_id })).code === 4128)

// Stop
await c.ask('groups.send', { room_id: 'r1', event_id: 'm5', payload: { text: 'slow ' + plan({ final: 'one two three four five six seven eight nine ten', wait: 400 }) } })
await until(async () => (await c.ask('groups.state', { room_id: 'r1' })).driver_status.working)
ok('stopped', (await c.ask('groups.stop', { room_id: 'r1', cancel_id: 's1' })).cancelled === 1)
const gone = await until(async () => { const x = await c.ask('groups.state', { room_id: 'r1' }); return !x.driver_status.working && x }, 5000); e = await log('r1'); await sleep(700)
ok('and nobody goes on', gone && e.at(-1).kind === 'turn.cancelled' && (await log('r1')).length === e.length, e.slice(-3))
// A newer message to the same member takes the place of the one at work.
await c.ask('groups.send', { room_id: 'r1', payload: { thread_id: 'th', text: '@bob first ' + plan({ final: 'a b c d e f g h i j k', wait: 400 }) } }); await until(async () => (await c.ask('groups.state', { room_id: 'r1' })).driver_status.working)
await c.ask('groups.send', { room_id: 'r1', payload: { thread_id: 'th', text: '@bob second ' + plan({ final: 'second answer' }) } }); e = await quiet('r1', 6)
ok('the newer message wins', e.some(x => x.kind === 'turn.cancelled' && x.payload.reason === 'superseded_by_newer_user_event') && said(e).at(-1) === 'bob: second answer', e.slice(-5))

// Who answers: a lead, or a router
const set = (o, id) => c.ask('groups.context', { room_id: 'r1', event_id: id, purpose: 'Ship it', notes: 'line one\nline two', ...o })
ok('a lead must be a member', (await set({ routing: 'lead', lead_member_id: 'zz' }, 'c0')).code === 4125)
ok('settings', (await set({ routing: 'lead', lead_member_id: 'a' }, 'c1')).context?.lead_member_id === 'a')
await c.ask('groups.send', { room_id: 'r1', payload: { text: 'who? ' + plan({ final: '{"assign":["bob"]}' }) } }); e = await quiet('r1', 7)
ok('the lead gives it to one', e.find(x => x.kind === 'room.assignment')?.payload.member_ids.join() === 'b' && said(e).at(-1).startsWith('bob: '), e.slice(-7).map(x => [x.kind, x.payload.member_ids]))
ok('purpose and notes reach them', JSON.stringify(seen.at(-1).body.messages).includes('Room purpose (set by the user): Ship it'))
await set({ routing: 'auto' }, 'c2')
await c.ask('groups.send', { room_id: 'r1', payload: { text: 'route ' + plan({ final: '{"members":["cleo"]}' }) } }); e = await quiet('r1', 8)
ok('the router picks', e.find(x => x.kind === 'room.routed')?.payload.member_ids.join() === 'c' && said(e).at(-1).startsWith('cleo: '), e.slice(-6).map(x => [x.kind, x.payload]))
ok('and knows what each is for', seen.some(x => JSON.stringify(x.body.messages).includes('- @ada (ADA): ada does ada things')))
await set({ routing: 'everyone' }, 'c3')

// Files, name, folder, members
const b64 = Buffer.from('some notes').toString('base64'), up = await c.ask('groups.attachment.upload', { room_id: 'r1', upload_id: 'u1', kind: 'file', name: '../n.txt', mime: 'text/plain', data_base64: b64 })
ok('a file', up.attachment_id && up.name === 'n.txt' && up.size === 10 && (await c.ask('groups.attachment.upload', { room_id: 'r1', upload_id: 'u1', kind: 'file', name: 'n.txt', mime: 'text/plain', data_base64: b64 })).idempotent, up)
ok('not before it is sent', (await c.ask('groups.attachment.download', { room_id: 'r1', event_id: '', attachment_id: up.attachment_id })).error)
const f = await c.ask('groups.send', { room_id: 'r1', payload: { text: '@ada read ' + plan({ final: 'read it' }), attachments: [{ attachment_id: up.attachment_id }] } }); e = await quiet('r1', 9)
ok('goes with a message', f.event?.payload.attachments[0].name === 'n.txt' && !JSON.stringify(e).includes(h.dir), f)
const at = /n\.txt at (\S+n\.txt)\]/.exec(JSON.stringify(seen.at(-1).body.messages))
ok('the member gets its path', at && fs.readFileSync(at[1], 'utf8') === 'some notes', at)
ok('and comes back', Buffer.from((await c.ask('groups.attachment.download', { room_id: 'r1', event_id: f.event.event_id, attachment_id: up.attachment_id })).data_base64, 'base64').toString() === 'some notes')
ok('a file of nobody', (await c.ask('groups.send', { room_id: 'r1', payload: { text: 'x', attachments: [{ attachment_id: 'zz' }] } })).code === 4111)
ok('a new name', (await c.ask('groups.rename', { room_id: 'r1', event_id: 'n1', name: 'Plan B' })).room?.name === 'Plan B')
ok('a folder that is there', (await c.ask('groups.workspace.set', { room_id: 'r1', event_id: 'w0', cwd: '/no/such' })).code === 4126 && (await c.ask('groups.workspace.set', { room_id: 'r1', event_id: 'w1', cwd: h.work })).workspace === h.work)
await c.ask('groups.send', { room_id: 'r1', payload: { text: '@ada where ' + plan({ steps: [[['terminal', { command: 'pwd' }]]], final: 'there' }) } }); await quiet('r1', 10)
ok('they work in it', JSON.stringify(seen.at(-1).body.messages).includes(h.work))
const rev = (await c.ask('groups.state', { room_id: 'r1' })).room.revision
ok('members: only from what was seen', (await c.ask('groups.members.update', { room_id: 'r1', event_id: 'mu1', expected_revision: 1, members: mem.slice(0, 2) })).code === 4129 && (await c.ask('groups.members.update', { room_id: 'r1', event_id: 'mu2', expected_revision: rev, members: mem.slice(0, 2) })).room?.members.length === 2)

// The log in pages
const p1 = await c.ask('groups.log', { room_id: 'r1', limit: 5 }), p2 = await c.ask('groups.log', { room_id: 'r1', since_seq: p1.cursor, limit: 5 }), t = await c.ask('groups.log', { room_id: 'r1', limit: 5, tail: true })
ok('pages', p1.events.length === 5 && p1.has_more && p2.events[0].seq === 6 && !t.has_more && t.events.at(-1).seq === t.latest_seq)

// The server dies in the middle of a turn
await c.ask('groups.create', { room_id: 'r2', name: 'Two', members: mem.slice(0, 2) })
await c.ask('groups.send', { room_id: 'r2', event_id: 'k', payload: { text: '@ada long ' + plan({ final: 'a b c d e f', wait: 1500 }) } }); await until(async () => (await c.ask('groups.state', { room_id: 'r2' })).driver_status.working)
s.kill('SIGKILL'); await s.gone; [s, c] = await serve()
const lost = await until(async () => { const x = (await c.ask('groups.state', { room_id: 'r2' })).driver_status; return x?.blocked && x }, 15000), la = lost?.pending_actions[0]
ok('an uncertain turn waits for the person', la?.kind === 'retry' && la.member_id === 'a' && (await log('r2')).at(-1).kind === 'turn.deferred', lost)
ok('run again', (await c.ask('groups.retry', { room_id: 'r2', member_id: 'a', task_id: la.task_id, execution_generation: la.execution_generation })).retried)
e = await quiet('r2'); ok('and it answers', e && said(e).join() === 'ada: a b c d e f' && e.find(x => x.kind === 'turn.started' && x.payload.execution_generation === 2), e && said(e))
ok('both rooms are there', (await c.ask('groups.list_all')).rooms.map(x => x.room_id).join() === 'r2,r1')

// A member on another machine, which is a second server with a home of its own
const h2 = home('groups-far', MP), s2 = start(h2, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }), l2 = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s2.out)), url2 = `http://127.0.0.1:${l2[1]}`
const c2 = await socket(`ws://127.0.0.1:${l2[1]}/api/ws?token=${TOKEN}`); await c2.event('gateway.ready'); c2.ask = async (n, p = {}) => { try { return await c2.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }
ok('a code only for an address that nobody can listen to', (await c2.ask('groups.peer.invite', { target_url: 'http://192.168.0.9:1' })).code === 4120)
const inv = await c2.ask('groups.peer.invite', { target_url: url2 + '/' }), far = { member_id: 'f', profile: 'default', handle: 'far', target: { kind: 'peer', peer_id: 'p1', installation_id: inv.catalog?.installation_id, profile: 'default', capability_digest: inv.catalog?.catalog_digest } }
ok('a code', inv.code?.startsWith('bhroom1.') && inv.endpoint.available && inv.target_profile === 'default', inv)
await c.ask('groups.create', { room_id: 'r3', name: 'Far', members: [mem[0], far] })
ok('without it the member says so', await (async () => { await c.ask('groups.send', { room_id: 'r3', payload: { text: '@far hi ' + plan({ final: 'x' }) } }); const e = await quiet('r3'); return e?.find(x => x.kind === 'turn.failed')?.payload.error.includes('no way to its machine') })())
ok('a wrong code', (await c.ask('groups.peer.register', { room_id: 'r3', member_id: 'f', target_url: url2, grant: 'x'.repeat(40) })).code === 5120 && (await c.ask('groups.peer.register', { room_id: 'r3', member_id: 'a', code: inv.code })).code === 4121)
const reg = await c.ask('groups.peer.register', { room_id: 'r3', member_id: 'f', code: inv.code }); ok('the right one', reg.registered && reg.transport_security === 'loopback', reg)
await c.ask('groups.send', { room_id: 'r3', payload: { text: '@far look ' + plan({ steps: [[['terminal', { command: 'rm -rf /tmp/q_no_such_dir' }]]], final: 'from far away' }) } })
const fa = (await until(async () => { const x = (await c.ask('groups.state', { room_id: 'r3' })).driver_status; return x?.pending_actions[0] && x }, 15000))?.pending_actions[0]
ok('its question comes to the room', fa?.kind === 'approval' && fa.member_id === 'f' && (await c.ask('groups.approve', { room_id: 'r3', ...fa, choice: 'once' })).approved, fa)
e = await quiet('r3', 2); ok('and its answer', e && said(e).join() === 'far: from far away' && e.find(x => x.kind === 'turn.tools'), e?.slice(-3))
ok('the code opens nothing else', (await fetch(url2 + '/api/sessions', { headers: { authorization: 'Bearer ' + inv.grant } })).status === 401 && (await fetch(url2 + '/api/room-link/probe', { method: 'POST', headers: { authorization: 'Bearer ' + 'y'.repeat(48) } })).status === 401)
ok('and no second room', (await fetch(url2 + '/api/room-link/turn', { method: 'POST', headers: { authorization: 'Bearer ' + inv.grant }, body: JSON.stringify({ task_id: 't', room_id: 'other', prompt: 'x' }) })).status === 403)
await c.ask('groups.send', { room_id: 'r3', payload: { text: '@far slow ' + plan({ final: 'a b c d e f g h i', wait: 500 }) } }); await until(async () => (await c.ask('groups.state', { room_id: 'r3' })).driver_status.working); await sleep(900)
await c.ask('groups.stop', { room_id: 'r3' }); ok('a stop reaches it', await until(async () => (await log('r3')).at(-1).kind === 'turn.cancelled', 6000) && await until(async () => !(await c2.ask('session.active_list')).sessions.some(x => x.status === 'working'), 6000))
ok('taken back', (await c2.ask('groups.peer.list')).grants.length === 1 && (await c2.ask('groups.peer.revoke', { grant: inv.grant })).revoked)
await c.ask('groups.send', { room_id: 'r3', payload: { text: '@far again ' + plan({ final: 'x' }) } }); e = await quiet('r3', 3)
ok('then it ends', e?.filter(x => x.kind === 'turn.failed').at(-1)?.payload.error.includes('no longer accepts') && (await c.ask('groups.state', { room_id: 'r3' })).driver_status.peer_routes[0].status === 'reauthorization_required')

// A copy of a room on the other machine, which goes on with it
const whole = await c.ask('groups.log', { room_id: 'r2', limit: 500 }), two = (await c.ask('groups.state', { room_id: 'r2' })).room
const rep = await c2.ask('groups.replicate', { room_id: 'r2', room_name: 'Two', members: two.members, page: whole })
ok('a copy', rep.caught_up && rep.stored_seq === whole.latest_seq && (await c2.ask('groups.replicate', { room_id: 'r2', room_name: 'Two', members: two.members, page: whole })).ingested === 0 && (await c2.ask('groups.replica_state', { room_id: 'r2' })).last_seq === whole.latest_seq, rep)
ok('is no room yet', (await c2.ask('groups.list')).rooms.length === 0 && (await c2.ask('groups.send', { room_id: 'r2', payload: { text: 'x' } })).code === 4111)
ok('a hole is refused', (await c2.ask('groups.replicate', { room_id: 'r2', room_name: 'Two', members: two.members, page: { ...whole, events: [{ ...whole.events[0], seq: 999 }] } })).code === 4116)
ok('taking over needs a yes', (await c2.ask('groups.promote', { room_id: 'r2' })).code === 4118)
const pro = await c2.ask('groups.promote', { room_id: 'r2', confirm: true }); ok('taken over', pro.authority_epoch === 2 && (await c2.ask('groups.list')).rooms.length === 1, pro)
ok('the old one lets go', (await c.ask('groups.demote', { room_id: 'r2', observed_gateway_id: pro.authority_gateway_id, observed_epoch: 2 })).authority_epoch === 2 && (await c.ask('groups.send', { room_id: 'r2', payload: { text: 'x' } })).code === 4111 && (await c.ask('groups.demote', { room_id: 'r2', observed_gateway_id: 'zz', observed_epoch: 2 })).code === 4119)
s2.kill(); await s2.gone; fs.rmSync(h2.dir, { recursive: true, force: true })

// The end of a room
const keys = fs.readdirSync(path.join(h.dir, 'rooms'))
ok('disbanded', (await c.ask('groups.disband', { room_id: 'r1' })).tombstone?.idempotent === false && (await c.ask('groups.disband', { room_id: 'r1' })).tombstone.idempotent && (await c.ask('groups.send', { room_id: 'r1', payload: { text: 'x' } })).code === 4111)
ok('its files go', keys.includes('r1') && await until(() => !fs.existsSync(path.join(h.dir, 'rooms/r1'))))
ok('its id stays taken, its log can be read', (await c.ask('groups.create', { room_id: 'r1', name: 'Plan B', members: mem })).code === 4110 && (await c.ask('groups.log', { room_id: 'r1', include_disbanded: true })).events?.length && (await c.ask('groups.list')).rooms.length === 2)
s.kill(); await s.gone; fs.rmSync(h.dir, { recursive: true, force: true })
done()
