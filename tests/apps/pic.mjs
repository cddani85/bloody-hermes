// Prints a picture into the log as a small JPEG in base64, because a log is all that some can read.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'
export const ps = (script, env = {}) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8', env: { ...process.env, ...env }, timeout: 60000 })
export function print(file, name) {
  const jpg = path.resolve(file) + '.jpg'
  if (process.platform === 'win32') ps(`Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($env:FROM); $w=[Math]::Min(1100,$i.Width); $b=New-Object Drawing.Bitmap($i,$w,[int]($i.Height*$w/$i.Width)); $e=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'}; $p=New-Object Drawing.Imaging.EncoderParameters(1); $p.Param[0]=New-Object Drawing.Imaging.EncoderParameter([Drawing.Imaging.Encoder]::Quality,[long]55); $b.Save($env:TO,$e,$p)`, { FROM: path.resolve(file), TO: jpg })
  else execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '50', '--resampleWidth', '1100', file, '--out', jpg], { stdio: 'ignore' })
  const b = fs.readFileSync(jpg).toString('base64'); console.log(`::group::picture ${name}`); for (let i = 0; i < b.length; i += 4000) console.log(`PIC ${name} ${b.slice(i, i + 4000)}`); console.log('::endgroup::')
}
// The whole screen.
export function screen(file) {
  if (process.platform === 'win32') ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $r=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $b=New-Object Drawing.Bitmap($r.Width,$r.Height); [Drawing.Graphics]::FromImage($b).CopyFromScreen($r.Location,[Drawing.Point]::Empty,$r.Size); $b.Save($env:TO)`, { TO: path.resolve(file) })
  else execFileSync('screencapture', ['-x', file])
}
