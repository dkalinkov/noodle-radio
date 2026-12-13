const { test } = require('node:test')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { station, createRenderer, broadcastHour, makeSong } = require('../../.cache/test/engine.cjs')
const references = require('./reference.json')

// Only decoder differences on the original recordings can skip PCM parity.
const inputs = {
  keys: {
    mp3: 'f70363a5378c4a353a189b7cacd945d29cf5cd82355848d71771f4ec4d79769e',
    pcm: 'b6b0111140e36a05f863ebba1142df94d2fb629789961cfcf25046fdb1e1fde0',
    cues: require('../../assets/samples/keys.json'),
  },
  notes: {
    mp3: 'fdbe10fe6f9ad80b2bca09a8b13d72f386d69c78e63752591bd7a0b1929159d9',
    pcm: 'de60a1e1fc8508438620516ede1bb09f7febbb8bf891aea00962c5eb60b3d047',
    cues: require('../../assets/samples/cues.json'),
  },
  touch: {
    mp3: '1bdbd0b90c3a87ee51a5c9c700f2d6abeb834d886923488fa7f8122c457589d4',
    pcm: '02f16b22d94069637e56c5ea88bdee5133320e27102992378b91d98114a0b4d9',
    cues: require('../../assets/samples/touch.json'),
  },
}
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const renderer = createRenderer(() => {})
let skip = false
for (const [bank, { mp3, pcm, cues }] of Object.entries(inputs)) {
  const source = fs.readFileSync(path.resolve(__dirname, '../../assets/samples', bank + '.mp3'))
  const raw = fs.readFileSync(path.resolve(__dirname, '../../.cache/test', bank + '.bin'))
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  test(bank + ' preserves its source recording and decodes every take', () => {
    assert.equal(sha256(source), mp3, bank + '.mp3 changed since the reference render')
    assert(samples.every(Number.isFinite), bank + ' contains invalid samples')
    const offset = samples.subarray(0, 3800).findIndex((x) => x > 0.4) - 1616
    assert(Math.abs(offset) <= 1400, bank + ' has no sync mark')
    for (const [voice, takes] of Object.entries(cues)) {
      for (const [start, length] of takes) {
        const take = samples.subarray(start + offset, start + offset + length)
        assert.equal(take.length, length, voice + ' truncated at ' + start)
        assert(
          take.some((x) => Math.abs(x) > 0.01),
          voice + ' silent at ' + start,
        )
      }
    }
  })
  if (sha256(raw) !== pcm) skip = 'Decoded bank differs from reference'
  renderer.send({ bank, samples })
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
