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
    legalComments: 'inline',
  }).outputFiles[0].text
}
fs.writeFileSync('engine.cjs', bundle('engine.js', 'node'))
const { channels } = require('./engine.cjs')
const { PNG } = require('pngjs')

// The original sprite was flattened against pink. Key the paper once, here,
// so the moving parts can share a single transparent texture on every sky.
function mascot(bytes) {
  const image = PNG.sync.read(bytes)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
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

let template = read('mockup/noodle-radio.html')
const icon = template
  .match(/<svg[\s\S]*?<\/svg>/)[0]
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
const favicon =
  '<link rel="icon" href="data:image/svg+xml;base64,' + Buffer.from(icon).toString('base64') + '">'
let header = template
  .slice(0, template.indexOf('      <nav>'))
  .replace('<title>', '<meta name="viewport" content="width=device-width,initial-scale=1"><title>')
  .replace('<link rel="stylesheet" href="shared.css" />', '<style>' + read('mockup/shared.css') + '</style>')
  .replace('<link rel="stylesheet" href="poster.css" />', '<style>' + read('mockup/poster.css') + '</style>')
  .replace('</head>', favicon + '<style>' + read('player.css') + read('crate.css') + '</style></head>')
  .replace('<body>', '<body><main id="panel">')
header +=
  '<nav aria-label="Stations">' +
  [3, 4, 5, 0, 1, 2]
    .map((i) => {
      const c = channels[i]
      return '<button data-id="' + i + '" title="' + c.style + '">' + (c.label || c.name) + '</button>'
    })
    .join('') +
  '</nav>' + read('tokyo.html')
let hero = template.slice(template.indexOf('<div class="art">'), template.indexOf('<footer'))
let player = template.slice(template.indexOf('<footer'), template.indexOf('      let seed'))
player = player
  .replace(
    '<div class="control circle">',
    '<button class="control circle" aria-label="Play"><svg class="play" width="31" viewBox="0 0 30 30"><path d="M4 1L28 15L4 29Z" fill="currentColor"/></svg>',
  )
  .replace('<svg width="26"', '<svg class="pause" width="26"')
  .replace('</div>', '</button>')
  .replace(
    /<div class="cover">[\s\S]*?(?=<div class="track">)/,
    `<button class="cover" aria-label="Open record crate" title="Open record crate" aria-haspopup="dialog">
      <span class="vinyl circle"></span>
      <span class="sleeve"></span>
      <svg class="badge circle" viewBox="0 0 32 32" stroke="currentColor" stroke-width="2.6"
           fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path class="expand" d="M8 16v8h8M16 8h8v8M9 23L23 9"/>
        <path class="heart" d="M16 25Q4 17 6 12A5.5 5.5 0 0 1 16 11A5.5 5.5 0 0 1 26 12Q28 17 16 25Z"/>
      </svg>
    </button>`,
  )
player = player.replace(
  /<svg\s+class="like"[\s\S]*?<\/svg>/,
  '<button class="again" aria-label="Replay song" title="Replay song"><svg width="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a9 9 0 1 1 1 9M3 3v6h6"/></svg></button>',
)
player = player
  .replace(
    '<svg width="28" viewBox="0 0 28 28">',
    '<button id="mute" aria-label="Mute"><svg width="28" viewBox="0 0 28 28"><path class="mute-cross" d="M18 10L26 18M26 10L18 18" stroke="currentColor" stroke-width="2.5"/>',
  )
  .replace('d="M18 9Q22', 'class="sound" d="M18 9Q22')
  .replace(
    /<b><\/b>/,
    '</button><input id="level" type="range" min="0" max="100" value="72" aria-label="Volume">',
  )
  .replace(
    /<svg\s+class="list"[\s\S]*?<\/svg>/,
    '<button class="list" aria-label="Next song" title="Next song"><svg width="29" viewBox="0 0 28 28" fill="currentColor"><path d="M3 4L20 14L3 24Z"/><rect x="21" y="4" width="4" height="20" rx="1"/></svg></button>',
  )
  .replace('class="wave"', 'class="wave" preserveAspectRatio="xMinYMid slice"')
  .replace(
    '<div class="live flex">LIVE</div>',
    `<button class="live flex" aria-pressed="false">
      <svg viewBox="0 0 32 32" width="24" fill="none" stroke="currentColor"
        stroke-linecap="round" stroke-width="2.6" aria-hidden="true">
        <circle cx="16" cy="16" r="3.6" stroke="none" fill="currentColor"/>
        <path d="M10 10Q5 16 10 22M22 10Q27 16 22 22M6 6Q-3 16 6 26M26 6Q35 16 26 26"/>
      </svg><span>Go live</span>
    </button>`,
  )
  .replace('<div class="track">', '<div class="track" aria-live="polite">')
player = player.replace(
  '</p>',
  '</p><div class="timeline" aria-hidden="true" hidden><time class="elapsed"></time><span><i></i></span><time class="total"></time></div>',
)
const samples =
  '<script type="text/plain" id="takes">' + fs.readFileSync('notes.mp3').toString('base64') + '</script>'
const credits =
  '<script type="text/plain" id="session-credits">' +
  read('credits.txt') +
  read('takes.txt') +
  '\n' +
  read('vendor/jtd.LICENSE') +
  '</script>'

const worker = bundle('worker.js')
const notices = '<script type="text/plain" id="tonal-license">' + read('vendor/tonal.LICENSE') + '</script>'
let page =
  header +
  hero +
  player +
  '</script></main>' +
  samples +
  '<script type="text/plain" id="keys">' +
  fs.readFileSync('keys.mp3').toString('base64') +
  '</script>' +
  '<script type="text/plain" id="touch">' +
  fs.readFileSync('touch.mp3').toString('base64') +
  '</script>' +
  credits +
  '<dialog id="credits" aria-label="Music credits"><form method="dialog"><strong>Session credits</strong><button aria-label="Close credits">×</button></form><label class="power" for="low"><input id="low" type="checkbox"><span>Low power<small id="mode"></small></span></label><pre></pre></dialog>' +
  read('crate.html') +
  notices +
  '<script type="text/plain" id="synthesis">' +
  worker +
  '</script>'
const uri = (p) => {
  const bytes = fs.readFileSync('mockup/' + p)
  const asset = p === 'images/noodle.png' ? mascot(bytes) : bytes
  return 'data:' + (p.endsWith('png') ? 'image/png' : 'font/woff2') + ';base64,' + asset.toString('base64')
}
page = page.replace(/url\(((?:fonts|images)\/[^)]+)\)/g, (_, p) => 'url(' + uri(p) + ')')
const licenses = fs
  .readdirSync('mockup/fonts')
  .filter((x) => x.endsWith('-LICENSE.txt') && !/^(dm-sans|space-mono)-/.test(x))
  .map((x) => read('mockup/fonts/' + x))
page += '<script type="text/plain" id="font-licenses">' + licenses.join('\n') + '</script></body></html>'
// Parallel test suites can build at the same time. Readers should always
// see one complete document, including when opening the source copy offline.
function writePlayer(directory, entry) {
  const file = directory + '/Noodle-Radio.html'
  const pending = file + '.' + process.pid + '.new'
  try {
    const script = '<script>' + bundle(entry) + '</script>'
    fs.writeFileSync(pending, page.replace('</body>', () => script + '</body>'))
    fs.renameSync(pending, file)
  } finally {
    fs.rmSync(pending, { force: true })
  }
}
writePlayer('.', 'test-player.js')
if (process.argv.includes('--publish')) writePlayer('..', 'player.js')
