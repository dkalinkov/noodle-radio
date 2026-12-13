/* global SR, loadInstruments, url */
const { chromium } = require('playwright-core')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const assert = require('node:assert/strict')
const file = process.argv[2] || 'Noodle-Radio.html'
const seconds = Number(process.argv[3] || 115)
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  })
  try {
    const tab = await b.newPage()
    await tab.context().setOffline(true)
    await tab.goto(pathToFileURL(path.resolve(file)).href)
    const readings = await tab.evaluate(
      async ({ count, low }) => {
        const start = performance.now()
        const worker = new Worker(url)
        let bytes = 0
        const send = worker.postMessage.bind(worker)
        worker.postMessage = (msg, transfer) => {
          if (msg.samples) bytes += msg.samples.length * 2
          send(msg, transfer)
        }
        await loadInstruments(worker)
        const decode = performance.now() - start
        const MiB = bytes / 2 ** 20
        const rows = []
        for (const [ch, seed] of [421, 9673, 8852, 23, 30, 12].entries()) {
          let total = 0,
            time = 0,
            first,
            worst = 0,
            longest = 0,
            blocks = 0,
            track
          do {
            const t = performance.now()
            let block = await new Promise((ok, fail) => {
              worker.onerror = (e) => fail(new Error(e.message))
              worker.onmessage = (e) => ok(e.data)
              worker.postMessage(!blocks ? { id: ch, ch, seed, low } : { id: ch, low })
            })
            const ms = performance.now() - t
            if (!blocks) {
              first = ms
              track = block.track
              if (track.seed !== seed) throw Error('Incorrect seed')
            }
            if (!!block.light !== low) throw Error('Profile changed during benchmark')
            if (block.left.length !== block.right.length || !block.left.length) throw Error('Missing audio')
            blocks++
            const len = block.left.length / SR
            longest = Math.max(longest, len)
            worst = Math.max(worst, ms / len)
            total += ms
            time += len
          } while (time < count)

          rows.push({
            ch,
            seconds: +time.toFixed(2),
            blocks,
            first: Math.round(first),
            ms: Math.round(total),
            msPerSecond: +(total / time).toFixed(2),
            worst: +worst.toFixed(1),
            longest: +longest.toFixed(2),
          })
        }
        worker.terminate()
        return { decode, MiB, rows }
      },
      { count: seconds, low: process.argv[4] === 'low' },
    )
    console.log(
      file,
      'Chromium',
      b.version(),
      'Decode ms',
      Math.round(readings.decode),
      'Decoded bank MiB',
      readings.MiB,
    )
    console.table(readings.rows)
    const sum = (k) => readings.rows.reduce((a, b) => a + b[k], 0)
    console.log(
      sum('seconds').toFixed(1),
      's of output,',
      (sum('ms') / sum('seconds')).toFixed(2),
      'ms/s including first block per station',
    )
    assert.equal(readings.rows.length, 6)
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
