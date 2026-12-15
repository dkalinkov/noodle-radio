const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const { resolve } = require('node:path')
const dir = resolve(__dirname, '../../.cache/test')
mkdirSync(dir, { recursive: true })
for (const name of ['notes', 'keys', 'touch', 'dust']) {
  const mp3 = resolve(__dirname, '../../assets/samples', name + '.mp3')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', mp3, '-f', 'f32le', resolve(dir, name + '.bin')])
}
