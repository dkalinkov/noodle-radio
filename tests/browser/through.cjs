/* global ctx, listeningTime, mascot, now, observeClock, pending, scope */
const { test } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const assert = require('node:assert/strict')
const { successor } = require('../../.cache/test/engine.cjs')
test('Audible track changes advance the title, sleeve and dance together', async () => {
  const b = await launch()
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'no-preference' })
    await p.context().setOffline(true)
    // Optional accelerated run. Keep the actual PCM and worker intact and speed
    // up only Web Audio's clock and its output sources, preserving scheduled starts.
    await p.addInitScript(
      (rate) => {
        Math.random = () => 9673 / 4294967296
        Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 })
        Object.defineProperty(navigator, 'deviceMemory', { value: 4 })
        if (rate === 1) return
        const Native = window.AudioContext
        window.AudioContext = class extends Native {
          get currentTime() {
            return super.currentTime * rate
          }
          getOutputTimestamp() {
            const output = super.getOutputTimestamp()
            if (!output.performanceTime) return output
            const performanceTime = performance.now()
            const age = (performanceTime - output.performanceTime) / 1000
            return { contextTime: (output.contextTime + age) * rate, performanceTime }
          }
          createBufferSource() {
            const node = super.createBufferSource(),
              start = node.start.bind(node)
            node.playbackRate.value = rate
            node.start = (when, offset) => start(when / rate, offset)
            return node
          }
        }
      },
      Number(process.argv[2] || process.env.PLAYBACK_RATE || 1),
    )
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(playerUrl)
    await p.evaluate(() => {
      // Capture the exact instant used to draw. At 8x a second clock
      // read can already be in the next output buffer.
      let time
      observeClock((clock) => {
        time = clock
      })
      const move = mascot.move
      mascot.move = (station, beat, strength) => {
        move(station, beat, strength)
        window.pose = { seed: now.seed, beat, time }
      }
    })
    await p.click('nav button:first-child')
    await p.waitForFunction(() => now)
    const first = await p.evaluate(() => now)
    await p.click('.cover')
    console.log('Playing offline', first)
    await p.waitForFunction(() => pending.some((cue) => cue.track), undefined, { timeout: 300000 })
    const queued = await p.evaluate(() => [now.seed, pending.find((cue) => cue.track).track, listeningTime()])
    console.log('Next queued while current continues', queued)
    assert.equal(await p.getAttribute('.cover', 'data-record'), 'lofi/' + first.seed)
    assert.equal(queued[0], first.seed)
    assert.equal(queued[1].seed, successor(first))
    assert(Math.abs(queued[1].start - first.start - first.duration) < 0.001)
    const before = await p.evaluate(() => window.pose)
    assert.equal(before.seed, first.seed)
    assert(Math.abs(before.beat - ((before.time - first.start) * first.tempo) / 60) < 0.1)
    await p.waitForFunction((seed) => now.seed !== seed, first.seed, { timeout: 55000 })
    const info = await p.evaluate(() => [now, listeningTime(), document.querySelector('h2').textContent])
    console.log('Auto-advanced', info)
    assert.equal(info[2], queued[1].title)
    assert.equal(await p.getAttribute('.cover', 'data-record'), 'lofi/' + info[0].seed)
    // The crate keeps the jacket the listener was inspecting.
    assert.equal(await p.textContent('#record-name'), first.title)
    await p.click('#save-record')
    assert.equal(await p.getAttribute('#shelf button', 'data-record'), 'lofi/' + first.seed)
    await p.keyboard.press('Escape')
    assert(
      Math.abs(info[1] - info[0].start) <
        0.1 * Number(process.argv[2] || process.env.PLAYBACK_RATE || 1) + 0.15,
    )
    await p.waitForFunction((seed) => window.pose.seed === seed, info[0].seed)
    const after = await p.evaluate(() => window.pose)
    assert(Math.abs(after.beat - ((after.time - info[0].start) * info[0].tempo) / 60) < 0.1)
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
})
