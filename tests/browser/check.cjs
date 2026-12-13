/* global ahead, ctx, generation, loaded, mixer, now, scope */
const { test } = require('node:test')
const { launch, playerUrl, output } = require('./fixture.cjs')
const assert = require('node:assert/strict')
const { successor } = require('../../.cache/test/engine.cjs')
test('Offline playback, controls and responsive layout', async () => {
  const b = await launch()
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
    const url = process.argv[2] || playerUrl
    await p.context().setOffline(url.startsWith('file:'))
    const errors = []
    p.on('request', (req) => {
      if (/^https?:/.test(req.url()) && req.url() !== url) errors.push(req.url())
    })
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    p.setDefaultTimeout(5000)
    await p.goto(url)
    await p.evaluate(() => document.fonts.ready)
    const sound = async () => {
      await p.waitForFunction(() => {
        const a = new Float32Array(512)
        scope.getFloatTimeDomainData(a)
        return loaded && now && ctx.currentTime - now.start > 0.85 && a.some((x) => x > 0.02)
      })
      const song = await p.evaluate(() => now)
      assert(song.duration >= 180 && song.duration <= 300)
      assert.equal(await p.textContent('h2'), song.title)
      const station = ['sunset', 'market', 'train', 'lofi', 'vaporwave', 'techno'][song.channel]
      for (const layer of ['.scenery', '.outfits']) {
        const art = p.locator(layer + ' > g:visible')
        assert.equal(await art.count(), 1)
        assert.equal(await art.getAttribute('class'), station)
      }
      console.log(song.channel, song.title, song.tempo, song.duration)
      return song
    }
    assert.equal(await p.locator('.outfits:visible, .scenery:visible').count(), 0)
    await p.click('.control')
    await p.waitForFunction(() => loaded && now)
    const playing = await p.evaluate(() => ({ generation, time: ctx.currentTime }))
    await p.click('#info')
    assert.equal(await p.isChecked('#station-looks'), false)
    await p.check('#station-looks')
    await p.keyboard.press('Escape')
    const first = await sound()
    assert.equal(first.channel, 3)
    assert(
      await p.evaluate(
        (before) => generation === before.generation && ctx.currentTime > before.time,
        playing,
      ),
    )
    await p.click('#info')
    await p.keyboard.press('ArrowRight')
    assert(await p.isVisible('#credits'))
    await p.getByText('Drum performances', { exact: true }).click()
    assert(await p.getByRole('link', { name: 'Groove MIDI Dataset' }).isVisible())
    await p.keyboard.press('Escape')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'info')
    await p.click('#info')
    assert(await p.isVisible('#preferences'))
    assert(await p.isChecked('#station-looks'))
    await p.keyboard.press('Escape')
    await p.evaluate(() => document.activeElement.blur())
    await p.screenshot({ path: output('desktop.png') })
    await p.click('.control')
    await p.waitForFunction(() => ctx.state === 'suspended')
    const elapsed = await p.evaluate(() => ctx.currentTime)
    await p.waitForTimeout(175)
    assert.equal(await p.evaluate(() => ctx.currentTime), elapsed)
    await p.click('.control')
    await p.waitForFunction(() => ctx.state === 'running')
    await p.click('#mute')
    await p.waitForFunction(() => mixer.gain.value < 0.01)
    await p.click('#mute')
    await p.waitForFunction(() => mixer.gain.value > 0.65)
    await p.click('.list')
    const next = await sound()
    assert.equal(next.seed, successor(first))
    assert.equal(next.channel, first.channel)
    await p.click('.again')
    const replay = await sound()
    assert.equal(replay.seed, next.seed)
    assert.equal(replay.title, next.title)
    for (const id of [4, 5, 0, 1]) {
      await p.click('nav button[data-id="' + id + '"]')
      assert.equal((await sound()).channel, id)
      assert.equal(await p.getAttribute('nav button[aria-pressed=true]', 'data-id'), String(id))
    }
    assert.equal((await sound()).channel, 1)
    await p.setViewportSize({ width: 390, height: 844 })
    await p.click('nav button:nth-child(6)')
    const jazz = await sound()
    assert.equal(jazz.channel, 2)
    await p.screenshot({ path: output('phone.png') })
    await p.click('.list')
    assert.equal((await sound()).seed, successor(jazz))
    await p.setViewportSize({ width: 1280, height: 720 })
    await p.click('nav button:nth-child(3)')
    await sound()
    await p.screenshot({ path: output('laptop.png') })
    const before = await p.evaluate(() => ahead)
    await p.waitForFunction((x) => ahead > x + 1, before, { timeout: 14500 })
    await sound()
    assert.deepEqual(errors, [])
    console.log(
      'Passed pause, volume, skip, replay, station switching, mobile layout and continuous audio',
      url,
    )
  } finally {
    await b.close()
  }
})
