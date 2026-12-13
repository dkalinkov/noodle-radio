/* global $, active, busy, ctx, job, listeningTime, live, loaded, mascot, now, poses, sources */
const { test } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const assert = require('node:assert/strict')
const page = process.argv[2] || playerUrl

async function checkTransport(p) {
  // Exercise history on an HTTP origin without relying on a development server.
  await p.route('http://noodle.test/**', (route) =>
    route.fulfill({ path: require('node:url').fileURLToPath(page), contentType: 'text/html' }),
  )
  await p.goto('http://noodle.test/?station=lofi&seed=23&light=night')
  await p.click('.list')
  await p.waitForFunction(() => now && !busy)
  const track = await p.evaluate(() => now)
  assert.notEqual(track.seed, 23)
  assert.equal(new URL(p.url()).searchParams.get('seed'), String(track.seed))
  await p.click('.control')
  await p.waitForFunction(() => ctx.state === 'suspended')
  // A fresh device timestamp is usable even without a baseLatency estimate.
  const lag = await p.evaluate(() => {
    Object.defineProperties(ctx, {
      baseLatency: { configurable: true, value: undefined },
      getOutputTimestamp: {
        configurable: true,
        value: () => ({ performanceTime: performance.now(), contextTime: ctx.currentTime - 0.25 }),
      },
    })
    const offset = ctx.currentTime - listeningTime()
    delete ctx.baseLatency
    delete ctx.getOutputTimestamp
    return offset
  })
  assert(Math.abs(lag - 0.25) < 0.01)
  assert(
    await p.evaluate(() => {
      const queued = [...sources]
      document.querySelector('nav button[data-id="5"]').click()
      return queued.length > 0 && queued.every((source) => !sources.has(source))
    }),
  )
  await p.waitForFunction(() => now?.channel === 5)
  const link = new URL(p.url()).searchParams
  assert.equal(link.get('station'), 'techno')
  assert.equal(link.get('light'), 'night')
  const seed = await p.evaluate(() => now.seed)
  assert.equal(link.get('seed'), String(seed))
  await p.evaluate(() => ctx.close())
  await p.waitForFunction(() => !active && !job)
  await p.setViewportSize({ width: 360, height: 640 })
  await p.waitForSelector('.phone .track')
  assert(
    await p.evaluate(() => {
      const message = $('.track p')
      return message.textContent.includes('retry') && message.scrollWidth <= message.clientWidth
    }),
  )
  await p.click('.control')
  await p.waitForFunction(() => ctx?.state === 'running' && now && loaded)
  assert.equal(await p.evaluate(() => now.seed), seed)
  await p.click('.live')
  await p.waitForFunction(() => live && now)
  assert.equal(new URL(p.url()).searchParams.get('live'), '1')
  assert(!new URL(p.url()).searchParams.has('seed'))
  await p.click('nav button[data-id="4"]')
  await p.waitForFunction(() => live && now?.channel === 4)
  assert.equal(new URL(p.url()).searchParams.get('station'), 'vaporwave')
  await p.click('.again')
  await p.waitForFunction(() => !live && now)
  assert(!new URL(p.url()).searchParams.has('live'))
  assert.equal(new URL(p.url()).searchParams.get('seed'), String(await p.evaluate(() => now.seed)))
  console.log('Current listening links, paused station change and retry after audio shutdown')
}

// These three songs have a steady tempo. Compare a bar of rendered poses
// against the output clock, independently of the player's queued bar index.
async function checkDance(p, track, station) {
  await p.waitForFunction(() => poses.at(-1)?.beat >= 4, undefined, { timeout: 7000 })
  const poses = await p.evaluate(() => window.poses)
  assert(poses.length > 10)
  for (const pose of poses) {
    assert.equal(pose.station, station)
    const expected = ((pose.time - track.start) * track.tempo) / 60
    assert(Math.abs(pose.beat - expected) < 0.06, 'Dance out of time with ' + track.title)
  }
  const range = (key) => {
    const values = poses.map((pose) => pose[key])
    return Math.max(...values) - Math.min(...values)
  }
  assert(range('foot') > 0 && range('hand') > 0)
  if (station === 'vaporwave') assert(range('x') > range('y'))
  if (station === 'lofi') assert(range('y') > range('x'))
  if (station === 'techno') assert(range('y') > 40)
}

async function checkMotionSettings(p) {
  const idle = () =>
    p.waitForFunction(
      () =>
        !document.querySelector('.brand.grooving') &&
        [...document.querySelectorAll('.mascot div, .brand svg, .brand .grooves, .brand strong span')].every(
          (part) => getComputedStyle(part).transform === 'none',
        ),
    )
  const dancing = () =>
    p.waitForFunction(
      () =>
        document.querySelector('.mascot.dancing') &&
        document.querySelector('.brand.grooving') &&
        getComputedStyle(document.querySelector('.brand .grooves')).transform !== 'none' &&
        [...document.querySelectorAll('.brand strong span')].some(
          (letter) => getComputedStyle(letter).transform !== 'none',
        ),
    )
  await p.click('.control')
  await idle()
  await p.click('.control')
  await dancing()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await idle()
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await dancing()
  // Headless tabs normally stay visible. Exercise the same visibility event
  // while audio crosses a bar line and ensure the first new pose catches up.
  const hidden = await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    return { count: poses.length, beat: poses.at(-1).beat, until: listeningTime() + 1.85 }
  })
  await p.waitForFunction((until) => listeningTime() >= until, hidden.until)
  assert.equal(await p.evaluate(() => poses.length), hidden.count)
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await p.waitForFunction((count) => poses.length > count, hidden.count)
  assert((await p.evaluate((count) => poses[count].beat, hidden.count)) > hidden.beat + 4)
  await p.click('.again')
  await p.waitForFunction(() => poses.at(-1).beat < 1)
  await p.click('nav button[data-id="2"]')
  await p.waitForFunction(() => poses.at(-1).station === 'train')
  assert((await p.evaluate(() => poses.at(-1).beat)) < 1)
}

test('Station artwork and two-bar dance gestures on a small phone', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 320, height: 568 } })
  await p.context().setOffline(true)
  await p.goto(playerUrl + '?station=vaporwave&seed=30&light=sunset')
  const original = async () => {
    assert.equal(await p.isChecked('#station-looks'), false)
    assert.equal(await p.locator('.outfits:visible, .scenery:visible').count(), 0)
    assert(await p.isVisible('.setting-sun'))
    assert(await p.isVisible('.roofs'))
  }
  await original()
  await p.click('#info')
  await p.check('#station-looks')
  assert.equal(await p.isVisible('.setting-sun'), false)
  await p.uncheck('#station-looks')
  await original()
  await p.check('#station-looks')
  // Compare the same point in successive bars. The second has a little
  // extra movement, even when joining mid-song without playing earlier beats.
  for (const [station, seed, beat, part, axis, minimum] of [
    ['lofi', 23, 7.5, '.bowl', 'f', 10],
    ['vaporwave', 30, 6.75, '.bowl', 'e', 15],
    ['techno', 12, 7.5, '.bowl', 'f', 7],
    ['sunset', 421, 7, '.bowl', 'e', 10],
    ['market', 9673, 7.5, '.snap', 'b', 0.1],
    ['train', 8852, 6.67, '.heel', 'b', 0.05],
  ]) {
    await p.goto(playerUrl + '?station=' + station + '&seed=' + seed)
    assert(await p.isVisible('.outfits > .' + station))
    assert(await p.isVisible('.scenery > .' + station))
    const change = await p.evaluate(
      ({ station, beat, part, axis }) => {
        function pose(at) {
          mascot.move(station, at, 1)
          return new DOMMatrix($(part).style.transform)[axis]
        }
        return Math.abs(pose(beat) - pose(beat - 4))
      },
      { station, beat, part, axis },
    )
    assert(change > minimum, station + ' should vary its second bar')
  }
  await p.click('#info')
  await p.uncheck('#station-looks')
  await p.goto(playerUrl + '?station=vaporwave&seed=30&light=sunset')
  await original()
})

test('Listening links, beat sync, motion preferences and recovery', async () => {
  const b = await launch()
  try {
    const p = await b.newPage({ reducedMotion: 'no-preference' })
    p.setDefaultTimeout(7500)
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 })
      Object.defineProperty(navigator, 'deviceMemory', { value: 4 })
    })
    if (page.startsWith('file:')) await p.context().setOffline(true)
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    for (const [ch, station, seed, scene] of [
      [3, 'lofi', 23, 'morning'],
      [4, 'vaporwave', 30, 'sunset'],
      [5, 'techno', 12, 'night'],
      [3, 'lofi', 0],
    ]) {
      await p.goto(
        page + '?station=' + station + '&seed=' + seed + (scene ? '&light=' + scene : '&power=low'),
      )
      if (scene) assert.equal(await p.getAttribute('html', 'data-light'), scene)
      await p.evaluate(() => {
        window.poses = []
        const move = mascot.move
        const matrix = (part) => new DOMMatrix(document.querySelector(part).style.transform)
        mascot.move = (station, beat, strength) => {
          move(station, beat, strength)
          const bowl = matrix('.bowl')
          poses.push({
            station,
            beat,
            time: listeningTime(),
            x: bowl.e,
            y: bowl.f,
            foot: matrix('.kick').b,
            hand: matrix('.snap').b,
          })
        }
      })
      await p.click('.control')
      await p.waitForFunction(() => loaded && now && ctx.currentTime - now.start > 0.6, undefined, {
        timeout: 6000,
      })
      const track = await p.evaluate(() => now)
      assert.equal(track.channel, ch)
      assert.equal(track.seed, seed)
      assert.equal(track.title, await p.textContent('h2'))
      if (seed === 0) {
        assert.equal(await p.evaluate(() => poses.length), 0)
        assert.equal(await p.locator('.brand.grooving').count(), 0)
      } else await checkDance(p, track, station)
      if (station === 'techno') await checkMotionSettings(p)
      console.log(page, station, seed, track.title)
    }
    if (page.startsWith('file:')) await checkTransport(p)
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
})
