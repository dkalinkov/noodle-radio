const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const { successor } = require('./load.cjs').load()
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu'] })
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
    await p.context().setOffline(true)
    // Optional accelerated run. Keep the actual PCM and worker intact and speed
    // up only Web Audio's clock and its output sources, preserving scheduled starts.
    await p.addInitScript(
      (rate) => {
        Math.random = () => 9673 / 4294967296
        if (rate === 1) return
        const Native = window.AudioContext
        window.AudioContext = class extends Native {
          get currentTime() {
            return super.currentTime * rate
          }
          createBufferSource() {
            const node = super.createBufferSource(),
              start = node.start.bind(node)
            node.playbackRate.value = rate
            node.start = (when) => start(when / rate)
            return node
          }
        }
      },
      Number(process.argv[2] || 1),
    )
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(require('node:url').pathToFileURL(process.cwd() + '/Noodle-Radio.html').href)
    await p.click('nav button:first-child')
    await p.waitForFunction(() => now)
    const first = await p.evaluate(() => now)
    console.log('Playing offline', first)
    await p.waitForFunction(() => pending.length > 0, undefined, { timeout: 300000 })
    const queued = await p.evaluate(() => [now.seed, pending[0], ctx.currentTime])
    console.log('Next queued while current continues', queued)
    assert.equal(queued[0], first.seed)
    assert.equal(queued[1].seed, successor(first))
    assert(Math.abs(queued[1].start - first.start - first.duration) < 0.001)
    await p.waitForFunction((seed) => now.seed !== seed, first.seed, { timeout: 55000 })
    const info = await p.evaluate(() => [now, ctx.currentTime, document.querySelector('h2').textContent])
    console.log('Auto-advanced', info)
    assert.equal(info[2], queued[1].title)
    assert(Math.abs(info[1] - info[0].start) < 0.1 * Number(process.argv[2] || 1) + 0.15)
    await p.waitForFunction(() => {
      const a = new Float32Array(512)
      scope.getFloatTimeDomainData(a)
      return ctx.currentTime - now.start > 2 && a.some((x) => x > 0.04)
    })
    assert.deepEqual(errors, [])
    console.log('Pass. Next song playing.')
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
