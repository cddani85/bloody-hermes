// Pets: the ones that come with the program, their calls, the list of Petdex, and making one.
import { model, home, start, until, socket, ok, done, sleep, PORT } from './lib.mjs'
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import zlib from 'node:zlib'
const MP = PORT + 9, IP = PORT + 10, TOKEN = 'test-token-0123456789'
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0) } return ~c >>> 0 }
const chunk = (t, d) => { const h = Buffer.alloc(8); h.writeUInt32BE(d.length); h.write(t, 4, 'latin1'); const e = Buffer.alloc(4); e.writeUInt32BE(crc(Buffer.concat([h.subarray(4), d]))); return Buffer.concat([h, d, e]) }
const png = (w, h, f) => { const r = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r.set(f(x, y), y * (w * 3 + 1) + 1 + x * 3); const i = Buffer.alloc(13); i.writeUInt32BE(w); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', i), chunk('IDAT', zlib.deflateSync(r, { level: 1 })), chunk('IEND', Buffer.alloc(0))]) }
const unpng = b => { let p = 8, w, h, z = []; while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12) } if (t === 'IDAT') z.push(b.subarray(p + 8, p + 8 + n)); p += n + 12 } return { w, h, z } }
const pink = [255, 0, 255], green = [60, 140, 70]
// Requests: a strip is asked for with a picture beside it. The first strip of each row has figures that touch.
const asked = [], rows = {}; let hold = 0
http.createServer((q, r) => { const d = []; q.on('data', x => d.push(x)); q.on('end', async () => {
  const body = Buffer.concat(d).toString('latin1'), strip = q.url.endsWith('/edits'); asked.push({ url: q.url, body })
  if (body.includes('forbidden hero')) { r.statusCode = 400; return r.end('{"error":{"message":"moderation_blocked by our safety system"}}') }
  if (hold) await sleep(hold)
  const key = (/frames showing ([^:.]*)/.exec(body) || [])[1] ?? 'sketch', bad = strip && !rows[key]; rows[key] = (rows[key] ?? 0) + 1
  const w = strip ? 768 : 256, h = strip ? 512 : 256, c = w / (strip ? 6 : 1)
  r.end(JSON.stringify({ data: [{ b64_json: png(w, h, (x, y) => { const u = x % c; return y > h * .3 && y < h * .8 && (bad ? true : u > c * .2 && u < c * .8) ? green : pink }).toString('base64') }] }))
}) }).listen(IP, '127.0.0.1')
await model(MP)
const h = home('pets', MP, `image_gen:\n  provider: openai\n  model: gpt-image-2-low\n  openai:\n    base_url: http://127.0.0.1:${IP}/v1\n`); fs.writeFileSync(path.join(h.dir, '.env'), 'OPENAI_API_KEY=sk-pets\n')
fs.mkdirSync(path.join(h.dir, 'cache'), { recursive: true }); fs.writeFileSync(path.join(h.dir, 'cache', 'petdex.json'), JSON.stringify({ pets: [{ slug: 'boba', displayName: 'Boba', spritesheetUrl: 'https://cdn.petdex.dev/curated/boba.webp' }, { slug: 'trap', displayName: 'Trap', spritesheetUrl: `http://127.0.0.1:${IP}/x.webp` }, { slug: '../up', spritesheetUrl: 'x' }] }))
const s = start(h, ['serve', '--host', '127.0.0.1', '--port', '0'], { HERMES_DASHBOARD_SESSION_TOKEN: TOKEN }); const l = await until(() => /^HERMES_BACKEND_READY port=(\d+)$/m.exec(s.out)); if (!l) { console.log(s.out, s.err); process.exit(1) }
const c = await socket(`ws://127.0.0.1:${l[1]}/api/ws?token=${TOKEN}`); await c.event('gateway.ready'); c.ask = async (n, p = {}) => { try { return await c.call(n, p) } catch (e) { return { error: e.message, code: e.code } } }

ok('none at first', (await c.ask('pet.info')).enabled === false)
let g = await c.ask('pet.gallery', { localOnly: true })
ok('seven of ours, none installed', g.pets?.length === 7 && g.pets.every(x => x.own && !x.installed) && !g.enabled, g)
g = await c.ask('pet.gallery'); ok('with the list of Petdex', g.pets.length === 9 && g.pets.find(x => x.slug === 'boba').curated && !g.pets.some(x => x.slug.includes('/')), g.pets.map(x => x.slug))
const t = await c.ask('pet.thumb', { slug: 'ember' }); ok('a small picture', t.ok && unpng(Buffer.from(t.dataUri.split(',')[1], 'base64')).w === 96)
ok('adopted', (await c.ask('pet.select', { slug: 'ember' })).displayName === 'Ember' && await c.event('pet.changed'))
const i = await c.ask('pet.info'), sheet = Buffer.from(i.spritesheetBase64 ?? '', 'base64')
ok('the whole pet', i.enabled && i.slug === 'ember' && unpng(sheet).w === 1536 && unpng(sheet).h === 1872 && i.stateRows[1] === 'running-right' && Object.values(i.framesByState).every(x => x === 6) && Object.keys(i.framesByState).length === 7 && i.scale === 0.33, { ...i, spritesheetBase64: 0 })
if (process.env.PET_SHOW) for (const x of g.pets.filter(x => x.own)) { await c.ask('pet.select', { slug: x.slug }); fs.writeFileSync(path.join(process.env.PET_SHOW, x.slug + '.png'), Buffer.from((await c.ask('pet.info')).spritesheetBase64, 'base64')) } else {
ok('sent once', (await c.ask('pet.info', { knownRevision: i.spritesheetRevision })).spritesheetUnchanged && (await c.ask('pet.info.meta')).spritesheetRevision === i.spritesheetRevision)
ok('bigger, within limits', (await c.ask('pet.scale', { scale: '0.5' })).scale === 0.5 && (await c.ask('pet.scale', { scale: 99 })).scale === 3 && (await c.ask('pet.scale', { scale: 'big' })).code === 4004)
await c.ask('pet.scale', { scale: 0.5 })
const cells = await c.ask('pet.cells', { state: 'wave', cols: 20 }); ok('as cells', cells.cols === 20 && cells.frames.length === 6 && cells.frames[0][0].length === 20 && cells.frames[0][0][0].length === 8, { ...cells, frames: cells.frames?.length })
ok('a name cannot leave the folder', (await c.ask('pet.select', { slug: '../../x' })).code === 4004 && (await c.ask('pet.remove', { slug: '..' })).code === 4004 && (await c.ask('pet.select', { slug: 'nobody' })).code === 5031)
ok('nor a picture come from elsewhere', /another host/.test((await c.ask('pet.select', { slug: 'trap' })).error) && !(await c.ask('pet.thumb', { slug: 'trap', url: `http://127.0.0.1:${IP}/x.webp` })).ok)
ok('off', (await c.ask('pet.disable')).ok && (await c.ask('pet.info')).enabled === false)
fs.mkdirSync(path.join(h.dir, 'profiles', 'ada'), { recursive: true }); fs.copyFileSync(path.join(h.dir, 'config.yaml'), path.join(h.dir, 'profiles', 'ada', 'config.yaml'))
const other = [await c.ask('pet.select', { slug: 'soot', profile: 'ada' }), await c.ask('pet.info.meta', { profile: 'ada' }), await c.ask('pet.info.meta'), await c.ask('pet.info', { profile: 'nobody' })]
ok('each agent has its own', other[1].slug === 'soot' && !other[2].enabled && other[3].code === 4064, other)

// Making one
const st = await c.ask('pet.generate.status'); ok('a provider is there', st.available && st.providers[0].name === 'openai' && st.providers[0].default, st)
ok('nothing to draw', (await c.ask('pet.generate', {})).code === 4004)
ok('a refusal is said in words', /blocked this prompt/.test((await c.ask('pet.generate', { prompt: 'forbidden hero', count: 1 })).error))
const d = await c.ask('pet.generate', { prompt: 'a moss ball', count: 3 }); ok('three sketches', d.ok && d.drafts.length === 3 && d.drafts[2].index === 2, { ...d, drafts: d.drafts?.length })
ok('they arrive one by one', c.events.filter(x => x.type === 'pet.generate.progress' && x.payload.token === d.token).length === 4)
ok('each asks for another look', new Set(asked.slice(-3).map(x => x.body)).size === 3)
const z = await c.ask('pet.hatch', { token: d.token, index: 1, name: 'Moss Ball', prompt: 'a moss ball' })
ok('hatched', z.ok && z.slug === 'moss-ball' && z.warnings.length === 0 && z.pet.framesByState?.run === 6 && z.pet.framesByRow['running-left'] === 6, { ...z, pet: z.pet?.framesByRow })
ok('a strip whose figures touch is asked for again', Object.entries(rows).filter(([k]) => k !== 'sketch').every(([, n]) => n === 2) && Object.keys(rows).length === 9, rows)
ok('eight rows are told of', c.events.filter(x => x.type === 'pet.hatch.progress' && x.payload.event === 'row').length === 8)
ok('not on by itself', !(await c.ask('pet.info.meta')).enabled && (await c.ask('pet.gallery', { localOnly: true })).pets.find(x => x.slug === 'moss-ball')?.generated)
ok('the sketches are gone', (await c.ask('pet.hatch', { token: d.token, index: 1, name: 'Again' })).code === 4004 && (await c.ask('pet.hatch', { token: '../../etc', name: 'x' })).code === 4004)
await c.ask('pet.select', { slug: 'moss-ball' }); const n = await c.ask('pet.rename', { slug: 'moss-ball', name: 'Señor Moss' })
ok('renamed, and still the one shown', n.slug === 'se-or-moss' && (await c.ask('pet.info.meta')).displayName === 'Señor Moss', n)
const x = await c.ask('pet.export', { slug: 'se-or-moss' }); ok('as a zip', x.filename === 'se-or-moss.zip' && Buffer.from(x.zipBase64, 'base64').includes('se-or-moss/pet.json'))
hold = 1500; const m = c.events.length, run = c.ask('pet.generate', { prompt: 'slow', count: 2 }); const tk = (await until(() => c.events.slice(m).find(x => x.type === 'pet.generate.progress'))).payload.token; await c.ask('pet.cancel', { token: tk })
ok('stopped', /cancelled/.test((await run).error))
ok('removed, and off', (await c.ask('pet.remove', { slug: 'se-or-moss' })).ok && !(await c.ask('pet.info.meta')).enabled && !fs.existsSync(path.join(h.dir, 'pets', 'se-or-moss')))
}
s.kill(); fs.rmSync(h.dir, { recursive: true, force: true }); done()
