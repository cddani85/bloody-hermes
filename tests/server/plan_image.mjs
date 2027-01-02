// A ChatGPT plan answers without a content type, and draws pictures. Nothing real is asked.
import { start, ok, done, PORT } from './lib.mjs'
import { plan, plan_home } from './planlist.mjs'
import fs from 'node:fs'; import path from 'node:path'
const script = { duck: { steps: [[['image_generate', { prompt: 'a duck', aspect_ratio: 'square' }]]], final: 'here is the duck' }, edit: { steps: [[['image_generate', { prompt: 'a red duck', image_url: 'in.png' }]]], final: 'now it is red' } }
const to = await plan(PORT + 1, script), h = await plan_home('planimage', to)
const run = async (...a) => { const p = start(h, a, to.env); p.stdin.end(); await p.gone; return p }
let p = await run('-z', 'hi'); ok('a plain message is answered', p.code === 0 && /plain answer/.test(p.out), [p.code, p.out, p.err])
p = await run('-z', 'draw a duck'); const d = to.drawn[0]
ok('the tool is offered on a plan', JSON.stringify(to.asked[0]).includes('- image_generate:'))
ok('the duck is drawn on the plan', /here is the duck/.test(p.out) && d?.path.endsWith('/images/generations') && d.body.model === 'gpt-image-2' && d.body.size === '1024x1024' && d.body.prompt === 'a duck', [p.out, p.err, d])
ok('with the sign-in and its workspace', /^Bearer /.test(d?.h.authorization) && d.h['chatgpt-account-id'] === 'ws-ann' && d.h.originator === 'bhermes', d?.h)
const told = JSON.parse((to.asked.at(-1)?.input || []).find(i => i.type === 'function_call_output')?.output || '{}')
ok('the picture is a file', told.success && fs.readFileSync(told.image).subarray(1, 4).toString() === 'PNG', told)
fs.copyFileSync(told.image, path.join(h.work, 'in.png')); p = await run('-z', 'edit it'); const e = to.drawn[1]
ok('a picture can be changed', /now it is red/.test(p.out) && e?.path.endsWith('/images/edits') && e.body.images?.[0].image_url.startsWith('data:image/png;base64,'), [p.out, p.err, e?.path])
to.close(); fs.rmSync(h.dir, { recursive: true, force: true }); done()
