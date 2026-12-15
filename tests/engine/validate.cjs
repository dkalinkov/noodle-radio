const assert = require('node:assert/strict')
const { makeSong, identity, successor, SR, charts, harmony } = require('../../.cache/test/engine.cjs')
const lofiRanges = {
  archtop: [50, 76],
  nylon: [50, 76],
  tenor: [48, 74],
  harmon: [58, 78],
  harp: [55, 79],
  guitar: [54, 78],
  wurli: [55, 79],
  pianet: [55, 79],
  parlor: [56, 80],
  vibes: [62, 80],
}
function validate(count) {
  const keys = ['C', 'F', 'Bb', 'Eb', 'Ab', 'G', 'D', 'A', 'E', 'Db', 'B', 'Gb']
  for (const set of charts) {
    const symbols = [...new Set(Object.values(set).flat().join(' ').split(' '))]
    for (const key of keys) {
      for (const h of harmony(key, symbols.join(' '))) {
        assert(h.chord.length === 4 && h.chord.every((n) => n >= 46 && n <= 70), JSON.stringify(h))
      }
    }
  }
  for (let ch = 0; ch < 6; ch++) {
    const durations = [],
      tunes = new Set(),
      rhythm = new Set(),
      opening = new Set()
    let seed = 421
    for (let i = 0; i < count; i++) {
      const song = makeSong(ch, seed),
        { meta: track, bars } = song
      assert(track.duration >= 180 && track.duration <= 300)
      assert.equal(bars.length % 4, 0)
      assert.equal(Math.round(track.duration * SR), bars.reduce((sum, b) => sum + b.frames, 0) - song.fade)
      assert.equal(bars.at(-1).final, true)
      for (const b of bars) {
        assert(b.root >= 28 && b.root < 40)
        const [lo, hi] = ch === 3 ? lofiRanges[b.lead] : ch < 3 ? [60, 81] : [54, 86]
        for (const [j, [tick, key, len]] of b.phrase.entries()) {
          assert(key >= lo && key <= hi && Number.isInteger(key))
          assert(
            tick >= 0 && len > 0 && tick + len <= (b.phrase[j + 1]?.[0] ?? 16),
            JSON.stringify({ seed, ch, bar: b.index, line: b.phrase }),
          )
        }
      }
      const melodic = bars.filter((b) => b.name === 'verse' && b.phrase.length > 0)
      const verse = (
        ch === 3 && !melodic.length
          ? bars.filter((b) => b.name === 'hook' && b.phrase.length > 0)
          : bars.filter((b) => b.name === 'verse')
      ).slice(0, 8)
      const notes = verse.flatMap((b) => b.phrase.map((e) => e[1]))
      tunes.add(notes.map((k) => k - notes[0]).join('/'))
      rhythm.add(verse.map((b) => b.phrase.map((e) => e[0]).join('.')).join('/'))
      opening.add(verse.map((b) => b.symbol).join('/'))
      durations.push(track.duration)
      seed = successor(track)
      const other = identity(ch, seed)
      for (const k of ['key', 'tempo', 'title', 'groove', 'opening']) assert.notEqual(other[k], track[k])
    }
    console.log(
      ch,
      durations.length,
      'songs, duration',
      Math.min(...durations).toFixed(2),
      '-',
      Math.max(...durations).toFixed(2),
      's, verse melodies',
      tunes.size,
      'rhythms',
      rhythm.size,
      'progressions',
      opening.size,
    )
    assert(tunes.size > durations.length * 0.97)
    if (ch >= 3) assert(rhythm.size > durations.length * 0.65)
  }
}
module.exports = { validate }
if (require.main === module) validate(Number(process.argv[2] || 80))
