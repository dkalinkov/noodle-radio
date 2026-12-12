const fs = require('node:fs'),
  assert = require('node:assert')
for (let i = 0; i < 6; i++) {
  const h = fs.openSync('full-' + i + '.pcm')
  for (const s of fs
    .readFileSync('logs.txt', 'utf8')
    .trim()
    .split('\n')
    .filter((l) => l[0] == i)) {
    const t = Number(s.split(' ')[2])
    if (!t) continue
    const samples = new Float32Array(2 * 32000 * 4)
    assert.equal(
      fs.readSync(h, samples, 0, samples.byteLength, Math.round((t - 1) * 32000) * 8),
      samples.byteLength,
    )
    let readings = []
    for (let j = 0; j < 40; j++) {
      let power = samples.subarray(j * 6400, (j + 1) * 6400).reduce((a, v) => a + v * v, 0) / 6400
      readings.push((10 * Math.log10(power)).toFixed(0))
    }
    const step = Math.abs(samples[64000] - samples[63998])
    assert(step < 0.14 && Math.min(...readings) > -55, 'Check audio around ' + t)
    console.log('transition', i, t, 'boundary step', step.toFixed(5))
    console.log(
      readings.slice(0, 10).join(' '),
      '|',
      readings.slice(10, 30).join(' '),
      '|',
      readings.slice(30).join(' '),
    )
  }
  fs.closeSync(h)
}
