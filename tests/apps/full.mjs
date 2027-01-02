// A stand-in for the ChatGPT plan, for a rehearsal of bench/full.py: node full.mjs 'command' FOLDER. The command finds a sign-in in FOLDER.
import fs from 'node:fs'; import { spawn } from 'node:child_process'
process.env.PORT='25500'; const { plan } = await import('../server/planlist.mjs')
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000)
const to = await plan(25501, { READY: { final: 'READY' }, 'one terminal command': { steps: ['mkdir -p out','printf one > out/1.txt','printf two > out/2.txt','printf three > out/3.txt'].map(c => [['terminal', { command: c }]]), final: 'done' },  })
const tok = `${b64({ alg: 'none' })}.${b64({ iat: now, exp: now + 36000, sub: 'ann', 'https://api.openai.com/auth': { chatgpt_account_id: 'ws-ann' } })}.sig`
const H=process.argv[3]; fs.mkdirSync(H,{recursive:true}); fs.writeFileSync(H+'/auth.json', JSON.stringify({ providers: { 'openai-codex': { tokens: { access_token: tok, refresh_token: 'KEEP-ME' } } } }))
const p = spawn('bash', ['-c', process.argv[2]], { env: { ...process.env, HERMES_HOME: H }, stdio: 'inherit' })
p.on('close', c => { const s = {}; for (const j of to.asked) { const k = JSON.stringify([j.model, j.service_tier, j.reasoning?.effort]); s[k] = (s[k]||0)+1 } console.log('exit', c, s); process.exit(c) })
