/* global $, bar, busy, ctx, generation, job, listeningTime, live, now, pending, sources, utcFrame */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { launch, playerUrl } = require('./fixture.cjs')
const { SR, broadcastHour } = require('../../.cache/test/engine.cjs')

test('Band controls fit the player and edit buffered audio on a downbeat', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage({ isMobile: true, hasTouch: true, reducedMotion: 'no-preference' })
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 })
    Object.defineProperty(navigator, 'deviceMemory', { value: 4 })
  })
  p.setDefaultTimeout(7500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.context().setOffline(true)
  await p.goto(playerUrl + '?station=lofi&seed=23')
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [320, 568],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    const fits = await p.evaluate(() => {
      const bounds = (selector) => $(selector).getBoundingClientRect()
      const band = bounds('#band-open')
      return (
        bounds('.wave').right < band.left &&
        (band.right < bounds('.live').left ||
          (bounds('.live').right < bounds('.wave').left && band.right < bounds('.vol').left))
      )
    })
    assert(fits, 'overlapping controls at ' + width)
    await p.tap('#band-open')
    assert(await p.evaluate(() => $('#band').scrollWidth === $('#band').clientWidth))
    assert.equal(await p.locator('#pads button').count(), 24)
    await p.keyboard.press('Escape')
  }
  await p.tap('#band-open')
  await p.selectOption('[data-part=lead] select', 'tenor')
  await p.tap('#band-play')
  await p.waitForFunction(() => bar && !busy && pending.length)
  const before = await p.evaluate(() => ({ generation, bar, start: now.start }))
  assert.equal(before.bar.index, 0)
  assert.equal(before.bar.mix.lead, 'tenor')
  await p.tap('#band-play')
  await p.waitForFunction(() => ctx.state === 'suspended')
  await p.tap('[data-part=bass] button')
  await p.selectOption('[data-part=chords] select', 'pianet')
  await p.tap('#clear-beat')
  await p.tap('[aria-label="Kick on beat 2"]')
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('Space')
  assert.equal(await p.getAttribute('[aria-label="Snare after beat 2"]', 'aria-pressed'), 'true')
  assert.equal(await p.textContent('#band-status'), 'Changes next bar')
  assert.equal(await p.evaluate(() => bar.mix.bass), undefined)
  await p.tap('#band-play')
  await p.waitForSelector('.beat-now')
  await p.evaluate(() => {
    window.beatGaps = 0
    window.observeClock(() => {
      if (bar?.index === 1 && !document.querySelector('.beat-now')) window.beatGaps++
    })
  })
  await p.waitForFunction(() => bar.index === 1 && !busy)
  assert.equal(await p.evaluate(() => window.beatGaps), 0)
  const after = await p.evaluate(() => ({
    generation,
    bar,
    start: now.start,
    queued: pending.map((x) => x.when),
    sources: sources.size,
  }))
  assert.equal(after.generation, before.generation)
  assert(Math.abs(after.start - before.start) < 1 / SR)
  assert.equal(after.bar.start, before.bar.end)
  assert.deepEqual(after.bar.mix, {
    lead: 'tenor',
    chords: 'pianet',
    bass: 'off',
    drums: { kick: 4, snare: 8, hat: 0 },
  })
  assert.equal(after.queued[0], after.bar.end)
  assert(after.sources <= after.queued.length + 2)
  await p.tap('#band-reset')
  await p.waitForFunction(() => bar.index === 2)
  assert(await p.evaluate(() => !Object.values(bar.mix).some(Boolean)))
  assert.equal(await p.getAttribute('[data-part=bass] button', 'aria-checked'), 'true')
  await p.tap('[data-part=lead] button')
  await p.tap('[data-part=lead] button')
  assert(!(await p.textContent('#band-status')).includes('next bar'))
  await p.tap('[data-part=lead] button')
  await p.keyboard.press('Escape')
  await p.tap('.again')
  await p.waitForFunction(() => now && bar.index === 0)
  assert.equal(await p.evaluate(() => bar.mix.lead), 'off')
  await p.tap('nav button[data-id="5"]')
  await p.waitForFunction(() => now?.channel === 5 && !busy)
  assert.equal(await p.evaluate(() => bar.mix.lead), undefined)
  assert.equal(await p.locator('#band-open.edited').count(), 0)
  assert.deepEqual(errors, [])
})

test('A late edit keeps the old bar playing and retries without restarting', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage({ reducedMotion: 'reduce' })
  await p.context().setOffline(true)
  await p.goto(playerUrl + '?station=techno&seed=12&power=low')
  await p.click('#band-open')
  await p.click('#band-play')
  await p.waitForFunction(() => bar && !busy)
  const start = await p.evaluate(() => {
    const receive = job.onmessage
    job.onmessage = (event) => {
      job.onmessage = receive
      setTimeout(() => receive(event), 850)
    }
    $('[data-part=bass] button').click()
    return now.start
  })
  await p.waitForFunction(() => bar.index === 1)
  assert.equal(await p.evaluate(() => bar.mix.bass), undefined)
  await p.waitForFunction(() => bar.index === 2)
  assert.equal(await p.evaluate(() => bar.mix.bass), 'off')
  assert(Math.abs((await p.evaluate(() => now.start)) - start) < 1e-6)
  assert.equal(await p.locator('.beat-now').count(), 0)
})

test('A local edit across a live handoff retains the UTC slot', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage()
  await p.context().setOffline(true)
  const slots = broadcastHour(4, 500001)
  await p.goto(playerUrl + '?station=vaporwave&live=1')
  await p.click('#band-open')
  await p.evaluate(
    (ms) => {
      const date = Date.now
      const shift = ms - date()
      Date.now = () => date() + shift
    },
    (slots[5].end / SR) * 1000 - 1500,
  )
  await p.click('#band-play')
  await p.waitForFunction(() => now)
  const id = await p.evaluate(() => {
    $('[data-part=chords] button').click()
    return generation
  })
  await p.waitForFunction((seed) => now?.seed === seed, slots[6].seed, { timeout: 6000 })
  const info = await p.evaluate(() => ({
    generation,
    live,
    bar,
    now,
    error: (utcFrame() - now.utc) / 32000 - (listeningTime() - now.start),
  }))
  assert.equal(info.generation, id)
  assert(info.live)
  assert.equal(info.now.utc, slots[6].start)
  assert.equal(info.bar.index, 0)
  assert.equal(info.bar.mix.chords, 'off')
  assert(Math.abs(info.error) < 0.18)
  assert.equal(await p.textContent('#band-song'), info.now.title)
})
