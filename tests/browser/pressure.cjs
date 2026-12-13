/* global $, SR, ahead, audible, busy, controls, ctx, generation, loaded, low, now, previousBus, ready, sources, test, toggle, ui */
const { test: runTest } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const assert = require('node:assert/strict')
const url = playerUrl
runTest('Bounded audio scheduling under rapid switches and CPU throttling', async () => {
  const b = await launch()
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await p.context().setOffline(true)
    const errors = []
    p.setDefaultTimeout(9000)
    p.on('pageerror', (err) => errors.push(err.message))
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 })
      Object.defineProperty(navigator, 'deviceMemory', { value: 4 })
      window.test = { jobs: 0, backlog: 0, max: 0, sent: 0, banks: 0, peak: 0, lost: 0 }
      const Base = window.Worker
      window.Worker = class extends Base {
        constructor(...a) {
          super(...a)
          test.jobs++
          this.addEventListener('message', ({ data }) => {
            test.backlog--
            if (data.id === generation) test.light = data.light
            if (data.id === generation && loaded && ahead < ctx.currentTime + 0.03) test.lost++
            test.peak = Math.max(test.peak, Math.max(0, ahead - ctx.currentTime) + data.left.length / SR)
          })
        }
        postMessage(data, transfer) {
          if (data.bank) test.banks++
          else {
            test.sent++
            test.max = Math.max(test.max, ++test.backlog)
          }
          super.postMessage(data, transfer)
        }
      }
    })
    await p.goto(url + '?station=vaporwave&seed=30')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
    for (const [width, height] of [
      [568, 320],
      [844, 390],
      [320, 568],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height })
      await p.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
      const missed = await p.evaluate(() =>
        [...document.querySelectorAll('main button, main select, main input')]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.width < 24 ||
              r.height < 24 ||
              r.bottom > innerHeight ||
              r.right > innerWidth ||
              !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            )
          })
          .map((el) => el.id || el.className || el.textContent),
      )
      assert.deepEqual(missed, [], 'Small or obstructed controls at width ' + width)
    }
    await p.tap('.control')
    await p.waitForFunction(() => loaded && now && !busy)
    await p.tap('#info')
    await p.check('#low')
    await p.tap('button[aria-label="Close settings and credits"]')
    await p.tap('.again')
    await p.waitForFunction(() => loaded && now && !busy && test.light)
    assert.equal(await p.locator('.mascot.dancing').count(), 0)
    assert(
      await p.evaluate(() => {
        low.click()
        return !ui.classList.contains('low') && $('#mode').textContent === 'Automatic · full sound'
      }),
    )
    await p.waitForSelector('.mascot.dancing')
    await p.evaluate(() => low.click())
    await p.tap('.control')
    await p.waitForFunction(() => ctx.state === 'suspended' && !busy)
    const sent = await p.evaluate(() => test.sent)
    await p.waitForTimeout(500)
    assert.equal(await p.evaluate(() => test.sent), sent)
    await p.reload()
    assert(await p.isChecked('#low'))
    await p.evaluate(() => {
      low.click()
      toggle.click()
      toggle.click()
    })
    await p.waitForFunction(() => ready)
    await p.evaluate(() => ready)
    assert.equal(await p.evaluate(() => test.sent), 0)
    assert(await p.isEnabled('.list'))
    await p.tap('.list')
    await p.waitForFunction(() => now)
    await p.evaluate(() => {
      window.previousBus = audible
      const disconnect = previousBus.disconnect.bind(previousBus)
      previousBus.disconnect = () => {
        test.disconnected = true
        disconnect()
      }
    })
    await p.evaluate(async () => {
      for (let i = 0; i < 36; i++) {
        controls[i % 6].click()
        await new Promise((resolve) => setTimeout(resolve, 17))
      }
      controls[2].click()
    })
    await p.waitForFunction(() => now?.channel === 5 && loaded && !busy)
    await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 6 })
    await p.waitForTimeout(10400)
    const stats = await p.evaluate(() => ({ ...test, nodes: sources.size, seconds: ahead - ctx.currentTime }))
    console.log('Rapid switches and pause/resume', stats)
    assert.equal(stats.jobs, 1)
    assert(stats.disconnected)
    assert.equal(stats.banks, 3)
    assert.equal(stats.max, 1)
    assert.equal(stats.lost, 0)
    assert(stats.peak < 10.1 && stats.nodes <= 6)
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
})
