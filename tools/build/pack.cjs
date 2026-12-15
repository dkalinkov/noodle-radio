const fs = require('node:fs')
const { resolve } = require('node:path')
const { buildSync } = require('esbuild')
const { PNG } = require('pngjs')

process.chdir(resolve(__dirname, '../..'))
const read = (file) => fs.readFileSync(file, 'utf8')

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
const styles = [
  'shared',
  'poster',
  'player',
  'settings/settings',
  'tokyo/picker',
  'collection/crate',
  'collection/tapes',
  'collection/daily',
  'wallpapers/wallpapers',
  'band/band',
  'sounds/sounds',
]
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
  .map((name) => ['font-' + name.replace('-LICENSE.txt', ''), read('assets/fonts/' + name)])

// Even non-executable script tags are parsed as raw text. Reject markup
// that could end the block or change how the HTML parser finds its end.
function scriptText(name, value) {
  if (/<\/script\b|<!--/i.test(value)) throw Error('Unsafe inline script content in ' + name)
  return value
}
function dataScripts(entries) {
  return Object.entries(entries)
    .map(([id, value]) => `<script type="text/plain" id="${id}">${scriptText(id, value)}</script>`)
    .join('\n')
}

const data = dataScripts({
  'session-credits': [read('assets/samples/credits.txt'), read('assets/samples/takes.txt')].join('\n'),
  'jtd-license': read('assets/licenses/jtd.LICENSE'),
  'tonal-license': read('assets/licenses/tonal.LICENSE'),
  'pop909-license': read('assets/licenses/pop909.LICENSE'),
  'hsa-license': read('assets/licenses/hsa.LICENSE'),
  ...Object.fromEntries(fontLicenses),
  synthesis: bundle('src/audio/worker.ts'),
  ambience: bundle('src/audio/ambience/worker.ts'),
})
const samples = dataScripts({
  takes: fs.readFileSync('assets/samples/notes.mp3').toString('base64'),
  keys: fs.readFileSync('assets/samples/keys.mp3').toString('base64'),
  touch: fs.readFileSync('assets/samples/touch.mp3').toString('base64'),
  dust: fs.readFileSync('assets/samples/dust.mp3').toString('base64'),
})
const parts = {
  favicon: '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">',
  styles,
  clock: read('src/player/tokyo/clock.html'),
  tokyo: read('src/player/tokyo/tokyo.html'),
  outfits: read('src/player/mascot/outfits.html'),
  picker: read('src/player/tokyo/picker.html'),
  settings: read('src/player/settings/settings.html'),
  crate: read('src/player/collection/crate.html'),
  wallpapers: read('src/player/wallpapers/wallpapers.html'),
  band: read('src/player/band/band.html'),
  sounds: read('src/player/sounds/sounds.html'),
  data,
  samples,
}
function page(entry) {
  const values = { ...parts, player: scriptText(entry, bundle(entry)) }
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
if (process.argv.includes('--test')) {
  fs.mkdirSync('.cache/test', { recursive: true })
  write('.cache/test/engine.cjs', bundle('tests/engine/entry.js', 'node'))
  write('.cache/test/Noodle-Radio.html', page('tests/browser/entry.js'))
}
fs.mkdirSync('dist', { recursive: true })
fs.cpSync('assets/wallpapers', 'dist/wallpapers', { recursive: true })
const standalone = page('src/player/main.ts')
write('dist/Noodle-Radio.html', standalone)
write('Noodle-Radio.html', standalone)
