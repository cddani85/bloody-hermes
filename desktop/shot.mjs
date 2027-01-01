// Runs the app against a real `bhermes serve` and the scripted model of tests/server/lib.mjs.
//   node desktop/shot.mjs ROUTE OUT.png [options of --shot]   a picture
//   node desktop/shot.mjs --window [options]                  the real window
// SHOT_HOME=DIR keeps the home folder between runs; PORT is the model's (19600).
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { model, home, BIN } from '../tests/server/lib.mjs'
const port = +(process.env.PORT || 19600), args = process.argv.slice(2)
await model(port)
let h = process.env.SHOT_HOME && fs.existsSync(path.join(process.env.SHOT_HOME, 'work')) ? { dir: process.env.SHOT_HOME, work: path.join(process.env.SHOT_HOME, 'work') } : home('shot', port)
if (process.env.SHOT_HOME && h.dir !== process.env.SHOT_HOME) { fs.cpSync(h.dir, process.env.SHOT_HOME, { recursive: true }); fs.rmSync(h.dir, { recursive: true }); h = { dir: process.env.SHOT_HOME, work: path.join(process.env.SHOT_HOME, 'work') } }
const config = path.join(h.dir, 'desktop.json')
if (!fs.existsSync(config)) fs.writeFileSync(config, JSON.stringify({ cwd: h.work }))
const app = fileURLToPath(new URL('bhermes-desktop', import.meta.url))
const p = spawn(app, args[0] === '--window' ? args.slice(1) : ['--shot', ...args], { stdio: 'inherit', env: { ...process.env, HOME: h.dir, BHERMES_HOME: h.dir, BHERMES_BIN: BIN, BHERMES_DESKTOP_CONFIG: config } })
process.on('uncaughtException', e => { console.error(e.message); p.kill(); process.exit(1) })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill())
p.on('exit', c => { if (!process.env.SHOT_HOME) fs.rmSync(h.dir, { recursive: true, force: true }); process.exit(c ?? 1) })
