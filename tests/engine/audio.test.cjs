const { test } = require('node:test')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { station, createRenderer, broadcastHour, makeSong } = require('../../.cache/test/engine.cjs')
const references = require('./reference.json')

// A different MP3 decoder can change the input samples. Always run the
// portable recovery and continuity checks before these exact comparisons.
const inputs = {
  keys: 'b6b0111140e36a05f863ebba1142df94d2fb629789961cfcf25046fdb1e1fde0',
  notes: 'de60a1e1fc8508438620516ede1bb09f7febbb8bf891aea00962c5eb60b3d047',
  touch: '02f16b22d94069637e56c5ea88bdee5133320e27102992378b91d98114a0b4d9',
}
const renderer = createRenderer(() => {})
let skip = false
for (const [bank, hash] of Object.entries(inputs)) {
  const raw = fs.readFileSync(path.resolve(__dirname, '../../.cache/test', bank + '.bin'))
  if (createHash('sha256').update(raw).digest('hex') !== hash) skip = 'Decoded bank differs from reference'
  renderer.send({ bank, samples: new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4) })
}
function digest(next, count) {
  const hash = createHash('sha256')
  for (let i = 0; i < count; i++) {
    const { track, bar, left, right } = next()
    hash
      .update(JSON.stringify([track, bar]))
      .update(left)
      .update(right)
  }
  return hash.digest('hex')
}
for (const { ch, seed, full, light, live, handoff } of references) {
  test('Station ' + ch + ' renders the reference PCM, transitions and late joins', { skip }, () => {
    const { bank } = renderer
    const slot = broadcastHour(ch, 500001)[5]
    const late = slot.start + Math.floor((slot.end - slot.start) * 0.75)
    const join = (at) => station(ch, seed, bank, { light: false }, at)
    assert.equal(digest(station(ch, seed, bank), makeSong(ch, seed).bars.length + 1), full)
    assert.equal(digest(station(ch, seed, bank, { light: true }), 5), light)
    assert.equal(digest(join(late), 3), live)
    assert.equal(digest(join(slot.end - 1000), 3), handoff)
  })
}
