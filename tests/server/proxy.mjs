// `bhermes proxy`: adds the configured key to requests and lets nobody else use it.
import { model, home, start, until, ok, done, PORT, seen, WIN } from './lib.mjs'
import fs from 'node:fs'
const MP = PORT + 31, AP = PORT + 32, m = await model(MP), h = home('proxy', MP)
const s = start(h, ['proxy', 'start', '--port', String(AP)]), base = `http://127.0.0.1:${AP}`
if (!await until(async () => { try { return (await fetch(base + '/health')).status } catch { } })) { console.log(s.out, s.err); process.exit(1) }
const token = fs.readFileSync(h.dir + '/proxy_token', 'utf8').trim(); ok('token is private', WIN || (fs.statSync(h.dir + '/proxy_token').mode & 0o77) === 0)
const call = (p, body, headers) => fetch(base + p, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...headers } })
const body = { model: 'mock-a', messages: [{ role: 'user', content: '{{"final":"through it","nodone":true}}' }] }
ok('no token', (await fetch(base + '/v1/chat/completions', { method: 'POST', body: JSON.stringify(body) })).status === 401)
ok('foreign host or page', (await call('/v1/models', null, { origin: 'https://evil.com' })).status === 403)
const r = await (await call('/v1/chat/completions', body)).json(); ok('forwards', r.choices?.[0].message.content === 'through it', r)
ok('with the right key', seen.at(-1).auth === 'Bearer upstream-secret' && !JSON.stringify(seen.at(-1).headers).includes(token), seen.at(-1).headers)
const t = await (await call('/v1/chat/completions', { ...body, stream: true })).text(); ok('streams and ends well', t.trim().endsWith('data: [DONE]') && t.includes('through'), t)
ok('models', (await (await call('/v1/models')).json()).data.length === 2)
ok('only model routes', (await call('/v1/../admin')).status >= 400 && (await call('/v1/files')).status >= 400)
ok('no secret printed', !(s.out + s.err).includes('upstream-secret'))
s.kill('SIGTERM'); await s.gone; m.close(); m.closeAllConnections(); done()
