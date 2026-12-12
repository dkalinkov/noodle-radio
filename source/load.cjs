const fs = require('node:fs')
const read = (file) => fs.readFileSync(file, 'utf8')
const library = read('vendor/tonal-6.19.1.min.js')
const source = [
  library,
  read('stations.js'),
  read('song.js'),
  read('broadcast.js'),
  read('harmony.js'),
  read('composer.js'),
  'const drumming=' + read('drumming.json') + ';',
  'const trio=' + read('trio.json') + ';',
  'const extraTakes=' + JSON.stringify(Object.keys(require('./touch.json'))) + ';',
  read('melody.js'),
  'const weights=' + read('models.json') + ';',
  read('director.js'),
  read('ensemble.js'),
  'const records=' + read('records.json') + ';',
  read('sides.js'),
  read('acoustic.js'),
  read('production.js'),
  read('room.js'),
  read('carry.js'),
  read('perform.js'),
  read('radio.js'),
  read('renderer.js'),
].join('\n')
const cues = { ...require('./cues.json'), ...require('./keys.json'), ...require('./touch.json') }
module.exports = {
  cues,
  source,
  load: () =>
    new Function(
      'cues',
      source +
        ';return {makeSong,identity,successor,station,SR,channels,charts,harmony,' +
        'broadcastAt,broadcastHour,hourFrames,broadcastSong,createRenderer,sketch,instruments}',
    )(cues),
}
