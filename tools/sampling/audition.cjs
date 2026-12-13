/* global SR, loadInstruments, url */
// Record actual offline worker output for a level-matched comparison.
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const target = process.argv[2] || '../../previous/ensemble/Noodle-Radio.html'
const cases = [
  [3, 23],
  [4, 30],
  [5, 12],
]
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...args])
const pcm = ['-f', 'f32le', '-ar', '32000', '-ac', '2']
const clips = []
async function record(browser, file, tag) {
  const tab = await browser.newPage()
  await tab.context().setOffline(true)
  await tab.goto(pathToFileURL(path.resolve(file)).href)
  for (const [channel, seed] of cases) {
    const { payload, track, latency } = await tab.evaluate(
      async ({ channel, seed }) => {
        const worker = new Worker(url)
        const legacy = loadInstruments.length === 0
        const samples = legacy ? await loadInstruments() : await loadInstruments(worker)
        const length = SR * 12
        const out = new Float32Array(length * 2)
        const start = performance.now()
        let cursor = 0,
          count = 0,
          track,
          latency
        try {
          while (cursor < length) {
            const block = await new Promise((ok, fail) => {
              worker.onmessage = (e) => ok(e.data)
              worker.onerror = (e) => fail(new Error(e.message))
              const request = count === 0 ? { id: channel, ch: channel, seed } : { id: channel }
              if (!count && legacy) request.samples = samples
              worker.postMessage(request)
            })
            if (!count) {
              track = block.track
              latency = performance.now() - start
            }
            if (count++ < (legacy ? 2 : 8)) continue
            for (let i = 0; i < block.left.length && cursor < length; i++, cursor++) {
              out[2 * cursor] = block.left[i]
              out[2 * cursor + 1] = block.right[i]
            }
          }
          let str = ''
          const raw = new Uint8Array(out.buffer)
          for (let i = 0; i < raw.length; i += 16384)
            str += String.fromCharCode(...raw.subarray(i, i + 16384))
          return { payload: btoa(str), track, latency }
        } finally {
          worker.terminate()
        }
      },
      { channel, seed },
    )
    console.log(tag, track.title, track.key, track.tempo, 'BPM, first block', Math.round(latency), 'ms')
    assert.equal(track.seed, seed)
    const bin = Buffer.from(payload, 'base64')
    const file = tag + '-' + channel + '.pcm'
    fs.writeFileSync(file, bin)
    const analysis = execFileSync('ffmpeg', [
      '-v',
      'error',
      ...pcm,
      '-i',
      file,
      '-af',
      'ebur128=metadata=1,ametadata=mode=print:file=-',
      '-f',
      'null',
      '-',
    ]).toString()
    const level = Number([...analysis.matchAll(/lavfi\.r128\.I=(-?[0-9.]+)/g)].at(-1)[1])
    assert(Number.isFinite(level) && level > -30)
    clips.push({ file, channel, level, tag })
  }
  await tab.close()
}
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  })
  try {
    await record(b, target, 'before')
    await record(b, 'Noodle-Radio.html', 'after')
  } finally {
    await b.close()
  }
  const wav = []
  for (const { file, level } of clips.sort((a, b) => a.channel - b.channel)) {
    const part = file + '.wav'
    ff([
      ...pcm,
      '-i',
      file,
      '-af',
      'volume=' + (-18 - level) + 'dB,afade=t=in:st=0:d=0.055,afade=t=out:st=11.6:d=0.4',
      '-c:a',
      'pcm_s24le',
      '-ar',
      '44100',
      part,
    ])
    console.log(file, level, 'LUFS')
    wav.push('-i', part)
  }
  const credits = [
    '../../assets/samples/credits.txt',
    '../../assets/samples/takes.txt',
    '../../assets/licenses/jtd.LICENSE',
  ]
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n')
  ff([
    ...wav,
    '-filter_complex',
    '[0:a][1:a][2:a][3:a][4:a][5:a]concat=n=6:v=0:a=1',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    '-metadata',
    'title=Noodle Radio • Before and after • Lo-fi / Vaporwave / Techno Funk',
    '-metadata',
    'comment=' + credits,
    'Noodle-Radio.mp3',
  ])
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
