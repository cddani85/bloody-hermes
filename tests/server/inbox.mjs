// What the desktop's routines, notifications, board and usage pages read: runs and their ends, the inbox,
// change events, real usage, and a file that is sent as JSON.
import fs from 'node:fs'
import { model, home, start, until, socket, ok, done, PORT } from './lib.mjs'
const mp = PORT + 1, TOKEN = 'test-token-0123456789'
await model(mp)
const h = home('inbox', mp)
const srv = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN })
const line = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(srv.out)), sp = line[1]
const rest = async (verb, p, body) => { const r = await fetch(`http://127.0.0.1:${sp}${p}`, { method: verb, headers: { 'x-hermes-session-token': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); const t = await r.text(); try { return { s: r.status, ...(t[0] === '[' ? { list: JSON.parse(t) } : JSON.parse(t)) } } catch { return { s: r.status, t } } }
const c = await socket(`ws://127.0.0.1:${sp}/api/ws?token=${TOKEN}`); await c.event('gateway.ready')

const job = await rest('POST', '/api/cron/jobs', { name: 'Brief', prompt: 'Say it {{"final":"Three mails wait."}}', schedule: '0 9 * * *', deliver: 'local' })
ok('job made', job.s === 200 && job.id, job)
ok('cron.changed', await c.event('cron.changed'))
await rest('POST', `/api/cron/jobs/${job.id}/trigger`, {})
const item = await until(async () => { const l = await c.call('inbox.list', {}); return l.items.find(x => x.job_id === job.id && !x.running && x.preview) }, 30000)
ok('the result is unread', item?.unread && item.preview.includes('Three mails') && item.job_name === 'Brief', item)
ok('limit is checked', (await c.raw('inbox.list', { limit: 0 })).error)
const from = c.events.length
await c.call('inbox.read', { session_id: item.session_id, read: true })
ok('inbox.changed', await c.event('inbox.changed', null, from))
ok('read', (await c.call('inbox.list', {})).unread_count === 0)
await c.call('inbox.read', { session_id: item.session_id, read: false })
ok('unread again', (await c.call('inbox.list', {})).unread_count === 1)
await c.call('inbox.read', { session_id: '', read: true })
ok('all read', (await c.call('inbox.list', {})).unread_count === 0)
const runs = await rest('GET', `/api/cron/jobs/${job.id}/runs?limit=5`)
ok('the run and its end', runs.runs?.[0]?.id === item.session_id && runs.runs[0].execution_outcome.status === 'completed' && runs.runs[0].execution_outcome.finished_at, runs)
await rest('PATCH', `/api/sessions/${item.session_id}`, { archived: true })
ok('an archived result is gone', (await c.call('inbox.list', {})).items.length === 0)

const use = await rest('GET', '/api/analytics/usage?days=7')
ok('usage', use.totals?.total_api_calls === 1 && use.totals.total_input === 100 && use.by_model[0].model === 'mock-a' && Array.isArray(use.skills.top_skills), use)

const t = await rest('POST', '/api/plugins/kanban/tasks', { title: 'Look', triage: true })
const sent = await rest('POST', `/api/plugins/kanban/tasks/${t.task.id}/attachments`, { filename: '../../evil.txt', content_base64: Buffer.from('hello').toString('base64') })
ok('a file as JSON', sent.attachment?.filename === 'evil.txt' && sent.attachment.stored_path.includes(t.task.id) && fs.readFileSync(sent.attachment.stored_path, 'utf8') === 'hello', sent)
ok('bad base64', (await rest('POST', `/api/plugins/kanban/tasks/${t.task.id}/attachments`, { filename: 'a', content_base64: '%%' })).s === 400)
srv.kill(); await srv.gone; fs.rmSync(h.dir, { recursive: true, force: true })
done()
