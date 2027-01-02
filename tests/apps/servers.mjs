// Runs the server checks one after the other, each with ports of its own. Used by the apps workflow.
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const all = process.argv.length > 2 ? process.argv.slice(2) : ['ws', 'acp', 'openai', 'proxy', 'hostile', 'accounts', 'codex', 'settings', 'desk', 'inbox', 'panels', 'signin', 'speed', 'plan_image', 'longjobs']
console.log('Not run here: page (it needs a browser from Playwright; the page is the same everywhere)')
let port = 24400, bad = []
for (const name of all) {
  const p = spawn(process.execPath, [fileURLToPath(new URL(`../server/${name}.mjs`, import.meta.url))], { env: { ...process.env, PORT: String(port += 20) } }); let out = ''
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); const t0 = Date.now(), late = setTimeout(() => { out += '\n(stopped after 10 minutes)'; p.kill('SIGKILL') }, 600000)
  const code = await new Promise(r => p.on('exit', r)); clearTimeout(late); if (code !== 0) bad.push(name)
  console.log(`::group::${name}: ${code === 0 ? 'good' : 'BAD'} in ${Math.round((Date.now() - t0) / 1000)}s`); console.log(out.slice(-9000)); console.log('::endgroup::')
}
console.log(bad.length ? 'BAD: ' + bad.join(', ') : 'all good'); process.exit(bad.length ? 1 : 0)
