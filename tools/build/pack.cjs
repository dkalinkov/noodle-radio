const fs = require('fs'),
  read = (p) => fs.readFileSync(p, 'utf8')
const { buildSync } = require('esbuild')
function bundle(entry, platform = 'browser') {
  return buildSync({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform,
    format: platform === 'node' ? 'cjs' : 'iife',
    target: 'es2022',
    charset: 'utf8',
    minify: platform === 'browser',
    legalComments: 'inline',
  }).outputFiles[0].text
}
const { resolve } = require('node:path')
process.chdir(resolve(__dirname, '../..'))
fs.mkdirSync('dist/test', { recursive: true })
write('dist/test/engine.cjs', bundle('src/engine/index.ts', 'node'))
const { channels } = require('../../dist/test/engine.cjs')
const { PNG } = require('pngjs')

// The original sprite was flattened against pink. Key the paper once, here,
// so the moving parts can share a single transparent texture on every sky.
function mascot(bytes) {
  const image = PNG.sync.read(bytes)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    // Along the outline, pixels blend ink (18,14,9) with paper (253,169,197).
    // Recover coverage from blue and remove the pink fringe from the ink.
    const paper = Math.min(1, (b - 9) / 188)
    if (paper < 0.07 || Math.abs(g - 14 - 155 * paper) > 24 || Math.abs(r - 18 - 235 * paper) > 29) continue
    data[i] = 18
    data[i + 1] = 14
    data[i + 2] = 9
    data[i + 3] = paper > 0.91 ? 0 : Math.round(255 * (1 - paper))
  }
  return PNG.sync.write(image)
}

const template = read('src/player/index.html')
const icon = template
  .match(/<svg[\s\S]*?<\/svg>/)[0]
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
const styles = ['shared', 'poster', 'player', 'collection/crate']
  .map((file) => read('src/player/' + file + '.css'))
  .join('\n')
  .replace(/url\(((?:fonts|images)\/[^)]+)\)/g, (_, file) => {
    const bytes = fs.readFileSync('assets/' + file)
    const asset = file === 'images/noodle.png' ? mascot(bytes) : bytes
    const type = file.endsWith('png') ? 'image/png' : 'font/woff2'
    return 'url(data:' + type + ';base64,' + asset.toString('base64') + ')'
  })
const fontLicenses = fs
  .readdirSync('assets/fonts')
  .filter((name) => name.endsWith('-LICENSE.txt') && !/^(dm-sans|space-mono)-/.test(name))
  .map((name) => read('assets/fonts/' + name))

const data = {
  takes: fs.readFileSync('assets/samples/notes.mp3').toString('base64'),
  keys: fs.readFileSync('assets/samples/keys.mp3').toString('base64'),
  touch: fs.readFileSync('assets/samples/touch.mp3').toString('base64'),
  'session-credits': [
    read('assets/samples/credits.txt'),
    read('assets/samples/takes.txt'),
    read('assets/licenses/jtd.LICENSE'),
  ].join('\n'),
  'tonal-license': read('assets/licenses/tonal.LICENSE'),
  'font-licenses': fontLicenses.join('\n'),
  synthesis: bundle('src/audio/worker.ts'),
}
const parts = {
  favicon: '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">',
  styles,
  stations: [3, 4, 5, 0, 1, 2]
    .map((id) => {
      const c = channels[id]
      return `<button data-id="${id}" title="${c.style}">${c.label || c.name}</button>`
    })
    .join(''),
  clock: read('src/player/tokyo/clock.html'),
  tokyo: read('src/player/tokyo/tokyo.html'),
  crate: read('src/player/collection/crate.html'),
  data: Object.entries(data)
    .map(([id, value]) => `<script type="text/plain" id="${id}">${value}</script>`)
    .join('\n'),
}
function page(entry) {
  const values = { ...parts, player: bundle(entry) }
  return template.replace(/{{(\w+)}}/g, (_, slot) => {
    if (!(slot in values)) throw Error('Unknown template field ' + slot)
    return values[slot]
  })
}

// Readers always see one complete document, even during a parallel build.
function write(file, contents) {
  const pending = file + '.' + process.pid + '.new'
  try {
    fs.writeFileSync(pending, contents)
    fs.renameSync(pending, file)
  } finally {
    fs.rmSync(pending, { force: true })
  }
}
write('dist/test/Noodle-Radio.html', page('tests/browser/entry.js'))
const standalone = page('src/player/main.ts')
write('dist/Noodle-Radio.html', standalone)
write('Noodle-Radio.html', standalone)
