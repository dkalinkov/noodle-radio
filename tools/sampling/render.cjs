const fs = require('node:fs'),
  assert = require('node:assert/strict')
const { station, SR, successor } = require('../../.cache/test/engine.cjs')
function decode(file) {
  const buf = fs.readFileSync(file + '.bin')
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
}
const samples = { notes: decode('notes'), keys: decode('keys'), touch: decode('touch'), dust: decode('dust') }
const whole = process.argv[2] === 'full'
const starts = [421, 9673, 8852, 23, 30, 12]
function interleave({ left, right }) {
  const audio = new Float32Array(left.length * 2)
  let peak = 0
  for (let i = 0; i < left.length; i++) {
    audio[i * 2] = left[i]
    audio[i * 2 + 1] = right[i]
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
  }
  assert(peak > 0.02 && peak < 1, 'Invalid signal ' + peak)
  return audio
}
for (let ch = Number(process.env.FROM || 0); ch < 6; ch++) {
  const gen = station(ch, Number(process.argv[3] || starts[ch]), samples)
  const file = fs.openSync((whole ? 'full-' : '') + ch + '.pcm', 'w')
  let start = 0,
    frames = 0,
    track = null,
    index = 0,
    blocks = 0
  while (whole ? index < 3 || frames - start < 4 * SR : blocks < Number(process.argv[2] || 2)) {
    const audio = gen()
    if (audio.track) {
      if (track) {
        assert.equal(successor(track), audio.track.seed)
        assert.equal(frames - start, Math.round(track.duration * SR))
      }
      index++
      start = frames
      track = audio.track
      console.log(ch, 'at', frames / SR, track.title, track.key, track.tempo, 'BPM', track.duration)
    }
    fs.writeSync(file, interleave(audio))
    frames += audio.left.length
    blocks++
  }
  fs.closeSync(file)
}
