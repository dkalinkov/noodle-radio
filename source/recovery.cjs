const assert = require('node:assert/strict')
const fs = require('node:fs')
const { source, cues } = require('./load.cjs')
// Feed simulated wall times to the same worker handler. All synthesis,
// mixing, compaction and messages are real. No deliberate busy-wait.
const factory = new Function(
  'cues',
  'performance',
  'postMessage',
  'let onmessage;' +
    source +
    '\n' +
    fs.readFileSync('worker.js', 'utf8') +
    '\nreturn {send:data=>onmessage({data}), bank, instruments, SR, makeSong, sketch, network, broadcastHour, station};',
)
let last,
  now = 0,
  delay = 0
const api = factory(cues, { now: () => (now += delay) }, (v) => {
  last = v
})
for (const bank of ['notes', 'touch', 'keys']) {
  const buf = fs.readFileSync(bank + '.bin')
  api.send({ bank, samples: new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4) })
  assert(api.bank[bank] instanceof Int16Array)
}
assert(Object.values(api.bank).reduce((a, b) => a + b.byteLength, 0) < 36 * 1024 * 1024)
const { SR } = api,
  seed = 30
for (const [ch, ms] of [421, 9673, 8852, 23, 30, 12].entries()) {
  const line = (s) => s.bars.map((b) => b.phrase)
  const song = api.makeSong(ch, ms)
  assert.deepEqual(line(song), line(api.makeSong(ch, ms)))
  assert.notDeepEqual(line(song), line(api.sketch(ch, ms)))
}
const run = (msg, ms, light) => {
  delay = ms
  api.send({ id: 42, ...msg })
  assert.equal(last.light, light)
  assert.equal(last.left.length, last.right.length)
  assert(last.left.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
  assert(last.left.some((x) => Math.abs(x) > 0.01))
  return last
}
const first = run({ ch: 4, seed }, 35, false)
for (let i = 0; i < 2; i++) run({}, 350, false)
for (let i = 0; i < 16; i++) run({}, 20, true)
run({}, 20, false)
run({}, 800, false)
run({}, 20, true)
for (let i = 0; i < 15; i++) run({}, 20, true)
const replay = run({ ch: 4, seed }, 35, false)
assert.deepEqual(first.left, replay.left)
assert.deepEqual(first.right, replay.right)
const lite = run({ ch: 4, seed, low: true }, 35, true)
assert.deepEqual(lite.track, first.track)
assert.notDeepEqual(first.left, lite.left)
assert.equal(first.left.length, lite.left.length)
const finale = api.broadcastHour(5, 500001)[5]
const short = run({ ch: 5, seed: finale.seed, liveFrame: finale.end - 5000 }, 180, false)
assert(short.left.length < SR)
run({}, 15, false)
console.log('Slow bars, recovery, forced savings, exact replay and deterministic scores passed')
// Check that the isolated resonators track the fundamental, including the
// fractional delay for a very low bass note.
for (const [voice, midi] of [
  ['guitar', 63],
  ['clav', 70],
  ['bass', 27],
  ['pianet', 54],
  ['vibes', 73],
]) {
  const play = api.instruments(seed, { light: false })
  const L = new Float32Array(SR)
  play(L, new Float32Array(SR), voice, 0, midi, 0.75, 0.2, 0.4, 0, 1, 0)
  const target = 440 * 2 ** ((midi - 69) / 12)
  let best = 0,
    cents
  for (let c = -30; c <= 30; c++) {
    const w = (2 * Math.PI * target * 2 ** (c / 1200)) / SR
    let x = 0,
      y = 0
    for (let i = 0; i < SR; i++) {
      x += L[i] * Math.cos(w * i)
      y += L[i] * Math.sin(w * i)
    }
    if (x * x + y * y > best) {
      best = x * x + y * y
      cents = c
    }
  }
  assert(best > 1 && Math.abs(cents) < 8)
  console.log(voice, midi, 'offset cents', cents)
}

// Compare a late join with the same passage played from the intro. A single
// warm-up bar leaves a little room and echo energy from the bar before it.
for (let ch = 0; ch < 6; ch++) {
  const slot = api.broadcastHour(ch, 500001)[5]
  const at = slot.start + Math.floor((slot.end - slot.start) * 0.75)
  const listen = (frame) => api.station(ch, slot.seed, api.bank, { light: false }, frame)
  const joined = listen(at)()
  const next = listen(slot.start)
  let playing = next()
  const overlap = listen(slot.start + Math.round(0.3 * SR))()
  assert.equal(overlap.bar.index, 0)
  assert.deepEqual(overlap.left, playing.left)
  assert.deepEqual(overlap.right, playing.right)
  const second = listen(slot.start + playing.left.length)()
  assert.equal(second.bar.index, 1)
  assert.equal(second.bar.offset, playing.left.length)
  while (playing.bar.index < joined.bar.index) playing = next()
  assert.deepEqual(playing.bar, joined.bar)
  let energy = 0, difference = 0
  for (const side of ['left', 'right']) {
    for (let i = 0; i < playing[side].length; i++) {
      energy += playing[side][i] ** 2
      difference += (joined[side][i] - playing[side][i]) ** 2
    }
  }
  const ratio = Math.sqrt(difference / energy)
  assert(ratio < 0.02, 'Live join changed the performance on station ' + ch)
  console.log('Station', ch, 'live join at bar', joined.bar.index, 'relative RMS difference', ratio)
}
