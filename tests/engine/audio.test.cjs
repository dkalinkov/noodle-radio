const { test } = require('node:test')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {
  station,
  createRenderer,
  broadcastHour,
  makeSong,
  successor,
} = require('../../.cache/test/engine.cjs')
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
  dust: {
    mp3: '537807484a5bc7abd83cf01245902022d83fd71196bbd754faf8094172d1ba0c',
    pcm: '7e54a11c8225372e4d6ad72ea791340721fd97d709173cfd5077740c85c3c005',
    cues: require('../../assets/samples/dust.json'),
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

test('Each part can play alone and drum pads land in the selected eighth on all stations', () => {
  const muted = { lead: 'off', chords: 'off', bass: 'off', drums: 'off' }
  for (const { ch, seed } of references) {
    const listen = (mix) => station(ch, seed, renderer.bank, { light: false }, undefined, mix)()
    const quiet = listen(muted)
    // The tape stations still have surface noise with all four parts muted.
    const delta = ({ left }) => left.map((sample, i) => sample - quiet.left[i])
    for (const [part, choice] of Object.entries({ lead: 'tenor', chords: 'guitar', bass: 'upright' })) {
      const solo = listen({ ...muted, [part]: choice })
      assert.deepEqual(solo.bar, quiet.bar)
      assert.deepEqual(solo.track, quiet.track)
      assert(
        delta(solo).some((x) => Math.abs(x) > 0.01),
        ch + ' silent ' + part,
      )
      assert(solo.left.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
      assert.notDeepEqual(solo.left, listen({ ...muted, [part]: part === 'bass' ? 'bass' : 'piano' }).left)
    }
    const drums = delta(listen({ ...muted, drums: { kick: 16, hat: 0, snare: 0 } }))
    const halfway = Math.floor(drums.length / 2)
    assert(drums.subarray(0, halfway).every((x) => x === 0))
    assert(drums.subarray(halfway, halfway + 6400).some((x) => Math.abs(x) > 0.03))
    assert.deepEqual(quiet.left, listen({ ...muted, drums: { kick: 0, hat: 0, snare: 0 } }).left)
  }
})

test('Rebuilding a bar for an edit retains the score and the next record', () => {
  for (const { ch, seed } of references) {
    const song = makeSong(ch, seed)
    const mix = { lead: 'vibes', chords: 'wurli', bass: 'off', drums: { kick: 17, snare: 68, hat: 170 } }
    const edit = (index) =>
      station(ch, seed, renderer.bank, { light: true }, undefined, mix, { index, mix: {} })()
    const middle = edit(9)
    assert.equal(middle.track, null)
    assert.equal(middle.bar.index, 10)
    assert.equal(
      middle.bar.offset,
      song.bars.slice(0, 10).reduce((sum, b) => sum + b.frames, 0),
    )
    assert.equal(middle.left.length, song.bars[10].frames)
    const first = edit(song.bars.length - 1)
    assert.equal(first.bar.index, 0)
    assert.equal(first.bar.offset, 0)
    assert.equal(first.track.seed, successor(song.meta))
  }
})

test('Selecting the current lead voice keeps its level instead of double-attenuating', () => {
  const rms = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
  const solo = { chords: 'off', bass: 'off', drums: 'off' }
  const cases = [
    [5, 'clav', (b) => b.name === 'build' && b.phrase.length > 0],
    [2, 'tenor', (b) => b.lead === 'tenor' && b.phrase.length > 0],
  ]
  for (const [ch, voice, match] of cases) {
    const { seed } = references.find((ref) => ref.ch === ch)
    const index = makeSong(ch, seed).bars.findIndex(match)
    assert(index > 0)
    const render = (mix) =>
      station(ch, seed, renderer.bank, { light: false }, undefined, mix, {
        index: index - 1,
        mix: { ...solo, lead: 'off' },
      })().left
    const quiet = render({ ...solo, lead: 'off' })
    const level = (mix) => rms(render(mix).map((x, i) => x - quiet[i]))
    const ratio = level({ ...solo, lead: voice }) / level(solo)
    assert(ratio > 0.85 && ratio < 1.15, `${voice} ratio ${ratio.toFixed(2)}`)
  }
})

test('Tape edits cross stations, carry a long fade into a fast second bar and loop', () => {
  const tracks = [
    { channel: 4, seed: 30 },
    { channel: 5, seed: 12 },
    { channel: 3, seed: 23 },
  ]
  for (const [index, { channel, seed }] of tracks.entries()) {
    const song = makeSong(channel, seed)
    const next = station(
      channel,
      seed,
      renderer.bank,
      { light: true },
      undefined,
      {},
      { index: song.bars.length - 1, mix: {} },
      { tracks, index },
    )
    const target = (index + 1) % tracks.length
    const first = next()
    assert.equal(first.track.tapeIndex, target)
    assert.equal(first.track.channel, tracks[target].channel)
    assert.equal(first.track.seed, tracks[target].seed)
    assert.equal(first.bar.offset, 0)
    const second = next()
    assert.equal(second.bar.offset, first.left.length)
    if (!index) {
      assert(song.fade > first.left.length)
      const dry = station(5, 12, renderer.bank, { light: true })
      dry()
      const plain = dry().left
      const end = song.fade - first.left.length
      assert.notDeepEqual(second.left.subarray(0, end), plain.subarray(0, end))
      assert.deepEqual(second.left.subarray(end), plain.subarray(end))
    }
  }
})
