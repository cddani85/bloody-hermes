// Puts the built programs into what people download: `pack/out`. Run on the system they are for.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'
const WIN = process.platform === 'win32', out = 'pack/out'; fs.rmSync('pack', { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true })
const install = fs.readFileSync('docs/install.md', 'utf8'), part = name => install.split(`<!-- ${name} -->`)[1].split('<!-- end -->')[0].trim().replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
const readme = ['Bloody Hermes', '', part(WIN ? 'windows' : 'mac'), '', part('chatgpt'), ''].join('\n')
const version = (/version: "([^"]+)"/.exec(fs.readFileSync('package.blood', 'utf8')) || [])[1]
if (WIN) {
  fs.copyFileSync('desktop/bhermes-desktop.exe', out + '/bhermes-desktop.exe'); fs.copyFileSync('bhermes.exe', out + '/bhermes.exe'); fs.writeFileSync(out + '/README.txt', readme.replace(/\r?\n/g, '\r\n'))
} else {
  const app = 'pack/Bloody Hermes/Bloody Hermes.app', c = app + '/Contents', mac = (...a) => execFileSync(a[0], a.slice(1), { stdio: 'inherit' })
  fs.mkdirSync(c + '/MacOS', { recursive: true }); fs.mkdirSync(c + '/Resources'); fs.copyFileSync('desktop/bhermes-desktop', c + '/MacOS/bhermes-desktop'); fs.copyFileSync('bhermes', c + '/MacOS/bhermes'); fs.copyFileSync('bhermes', 'pack/Bloody Hermes/bhermes'); fs.writeFileSync('pack/Bloody Hermes/README.txt', readme)
  const set = 'pack/icon.iconset'; fs.mkdirSync(set)
  for (const n of [16, 32, 128, 256, 512]) for (const k of [1, 2]) execFileSync('sips', ['-z', String(n * k), String(n * k), 'assets/icon.png', '--out', `${set}/icon_${n}x${n}${k === 2 ? '@2x' : ''}.png`], { stdio: 'ignore' })
  mac('iconutil', '-c', 'icns', set, '-o', c + '/Resources/icon.icns')
  const key = (k, v) => `  <key>${k}</key>\n  ${v === true ? '<true/>' : `<string>${v}</string>`}\n`
  fs.writeFileSync(c + '/Info.plist', `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${key('CFBundleName', 'Bloody Hermes')}${key('CFBundleDisplayName', 'Bloody Hermes')}${key('CFBundleIdentifier', 'org.bloodyhermes.desktop')}${key('CFBundleExecutable', 'bhermes-desktop')}${key('CFBundleIconFile', 'icon')}${key('CFBundlePackageType', 'APPL')}${key('CFBundleShortVersionString', version)}${key('CFBundleVersion', version)}${key('LSMinimumSystemVersion', '13.0')}${key('LSApplicationCategoryType', 'public.app-category.developer-tools')}${key('NSMicrophoneUsageDescription', 'To dictate and to talk with your agent, when you turn it on.')}${key('NSHighResolutionCapable', true)}</dict>\n</plist>\n`)
  for (const f of [c + '/MacOS/bhermes', 'pack/Bloody Hermes/bhermes', app]) { fs.existsSync(f) && mac('chmod', '-R', 'u+rwX,go+rX', f) } for (const f of ['bhermes', 'bhermes-desktop']) fs.chmodSync(c + '/MacOS/' + f, 0o755); fs.chmodSync('pack/Bloody Hermes/bhermes', 0o755)
  mac('plutil', '-lint', c + '/Info.plist'); mac('codesign', '--force', '-s', '-', c + '/MacOS/bhermes'); mac('codesign', '--force', '-s', '-', 'pack/Bloody Hermes/bhermes'); mac('codesign', '--force', '-s', '-', app); mac('codesign', '--verify', '--deep', '--strict', '--verbose=2', app)
  // A plain zip would lose what makes the programs run, so the folder is packed once more by itself.
  mac('ditto', '-c', '-k', '--keepParent', 'pack/Bloody Hermes', out + '/Bloody-Hermes-mac.zip')
}
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(out + '/' + f).size)
