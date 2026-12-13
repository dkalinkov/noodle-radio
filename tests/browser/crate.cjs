/* global ctx, generation, loaded, now */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const { PNG } = require('pngjs')
const { identity, successor } = require('../../.cache/test/engine.cjs')

const url = playerUrl
const query = '?station=lofi&seed=23'

async function testCrate(p) {
  const jacket = () => p.innerHTML('.sleeve')
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('noodle-records-v1')))
  await p.goto(url + query + '&light=morning')
  const original = await jacket()
  assert.match(original, /Rain Notes/)
  await p.click('.cover')
  assert.equal(await p.innerHTML('#print'), original)
  assert.equal(await p.evaluate(() => !!ctx), false)
  assert(await p.isHidden('#next-page'))
  await p.click('#save-record')
  assert.deepEqual(await saved(), [{ station: 'lofi', seed: 23 }])
  await p.click('#record-play')
  await p.waitForFunction(() => now?.seed === 23 && loaded)
  assert.equal(await jacket(), original)
  await p.click('.again')
  await p.waitForFunction(() => now?.seed === 23 && loaded)
  assert.equal(await jacket(), original)
  await p.click('.list')
  await p.waitForFunction(() => now && now.seed !== 23)
  assert.notEqual(await jacket(), original)
  await p.click('.cover')
  await p.click('#save-record')
  await p.click('#shelf button[data-record="lofi/23"]')
  await p.click('#record-play')
  await p.waitForFunction(() => now?.seed === 23 && loaded)
  assert.equal(await jacket(), original)

  // A new document has no audio or artwork cached. Rebuild all six
  // stations from the compact saved list, including both seed bounds.
  for (const [station, seed] of [
    ['vaporwave', 30],
    ['techno', 12],
    ['train', 23],
    ['sunset', 0],
    ['market', 4294967295],
  ]) {
    await p.goto(url + '?station=' + station + '&seed=' + seed)
    assert.equal(await p.getAttribute('.cover', 'data-record'), station + '/' + seed)
    await p.click('.cover')
    await p.click('#save-record')
  }
  assert.equal((await saved()).length, 7)
  await p.reload()
  await p.click('.cover')
  assert.equal(await p.locator('#shelf button').count(), 5)
  await p.focus('#next-page')
  await p.keyboard.press('Enter')
  assert.equal(await p.locator('#shelf button').count(), 2)
  assert(await p.evaluate(() => document.activeElement.matches('#shelf button')))
  await p.click('#shelf button[data-record="lofi/23"]')
  assert.equal(await p.innerHTML('#print'), original)
  await p.click('#record-play')
  await p.waitForFunction(() => now?.channel === 3 && now.seed === 23)
  assert.equal(await jacket(), original)
  assert.equal(await p.textContent('h2'), 'Rain Notes')

  await p.goto(url + query + '&power=low&light=night')
  assert.equal(await jacket(), original)
  await p.click('.cover')
  assert.equal(await p.getAttribute('#save-record', 'aria-pressed'), 'true')
  await p.click('#save-record')
  assert.equal((await saved()).length, 6)
  await p.reload()
  await p.click('.cover')
  assert.equal(await p.getAttribute('#save-record', 'aria-pressed'), 'false')
  // An unrelated stylesheet with inaccessible CSS rules must not block export.
  await p.route('https://theme.test/site.css', (route) =>
    route.fulfill({ contentType: 'text/css', body: 'aside { color: red }' }),
  )
  await p.addStyleTag({ url: 'https://theme.test/site.css' })
  await p.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = encode
      callback(null)
    }
  })
  await p.click('#export-record')
  await p.waitForFunction(() => document.querySelector('#crate-note').textContent.includes('try again'))
  const download = p.waitForEvent('download')
  await p.click('#export-record')
  const file = await download
  assert.equal(await p.textContent('#crate-note'), '')
  assert.match(file.suggestedFilename(), /Rain Notes.*lofi-23\.png$/)
  const { width, height, data } = PNG.sync.read(fs.readFileSync(await file.path()))
  assert.equal(width, 1440)
  assert.equal(height, 1440)
  // The downloaded sleeve has a completely opaque background and printed title.
  let ink = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) assert.fail('Unexpected transparency in print')
    const y = Math.floor(i / 4 / width)
    if (y > 130 && y < 300 && data[i] < 60) ink++
  }
  assert(ink > 45000)
  await p.keyboard.press('Escape')
  await p.click('.list')
  await p.waitForFunction(() => now && loaded)
  assert.equal(await p.evaluate(() => now.seed), successor(identity(3, 23)))
  console.log('Six stations, replay, skip, crate pagination, saved playback, removal and offline PNG export')
}

async function testPendingSkip(p) {
  await p.goto(url + query)
  // Both clicks happen before the first worker response. The outgoing sleeve
  // still shows Rain Notes, while the paused request is for its successor.
  await p.evaluate(() => {
    document.querySelector('.list').click()
    document.querySelector('.control').click()
  })
  await p.waitForFunction(() => ctx.state === 'suspended')
  await p.click('.cover')
  assert.equal(await p.textContent('#record-name'), 'Rain Notes')
  await p.click('#record-play')
  await p.waitForFunction(() => now && loaded)
  assert.equal(await p.evaluate(() => now.seed), 23)

  // Once that song is audible, the same control must pause and resume it.
  const id = await p.evaluate(() => generation)
  for (const state of ['suspended', 'running']) {
    await p.click('.cover')
    await p.click('#record-play')
    await p.waitForFunction((state) => ctx.state === state, state)
    assert.equal(await p.evaluate(() => generation), id)
  }
}

async function testStorageFallback(p) {
  await p.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Storage disabled')
      },
    })
  })
  await p.goto(url + '?station=techno&seed=12')
  await p.tap('.cover')
  await p.tap('#save-record')
  assert.match(await p.textContent('#crate-note'), /only in this tab/)
  await p.tap('#crate [aria-label="Close record crate"]')
  await p.tap('.cover')
  assert.equal(await p.locator('#shelf button').count(), 1)
  await p.tap('#record-play')
  await p.waitForFunction(() => now?.title === 'Turbo Hook')
  await p.tap('.cover')
  await p.tap('#record-play')
  await p.waitForFunction(() => ctx.state === 'suspended')
  console.log('Touch controls and session-only collection with storage blocked')
}

async function testStorageUpdates(p) {
  const key = 'noodle-records-v1'
  await p.goto(url + query)
  await p.evaluate((key) => localStorage.setItem(key, 'invalid JSON'), key)
  await p.reload()
  await p.click('.cover')
  await p.click('#save-record')
  const read = () => p.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
  const rain = { station: 'lofi', seed: 23 }
  const other = { station: 'train', seed: 44 }
  assert.deepEqual(await read(), [rain])

  // Simulate a second tab writing before this tab gets its storage event.
  const update = (entries) =>
    p.evaluate(
      ({ key, entries }) => {
        localStorage.setItem(key, JSON.stringify(entries))
        document.querySelector('#save-record').click()
      },
      { key, entries },
    )
  await update([other, rain])
  assert.deepEqual(await read(), [other])
  await update([rain, other]) // The other tab saved this song too.
  assert.deepEqual(await read(), [rain, other])
  assert.equal(await p.locator('#shelf button').count(), 2)
  await p.keyboard.press('Escape')
  await p.evaluate((key) => localStorage.setItem(key, '[]'), key)
  await p.click('.cover')
  assert.equal(await p.locator('#shelf button').count(), 0)
  await p.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function () {
      Storage.prototype.setItem = write
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await p.click('#save-record')
  assert.deepEqual(await read(), [])
  assert.match(await p.textContent('#crate-note'), /only in this tab/)
  await p.evaluate(
    ({ key, other }) => {
      localStorage.setItem(key, JSON.stringify([other]))
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    },
    { key, other },
  )
  assert.equal(await p.locator('#shelf button').count(), 2)
  await p.click('#shelf button[data-record="train/44"]')
  await p.click('#save-record')
  assert.deepEqual(await read(), [rain])
  assert.equal(await p.textContent('#crate-note'), '')
  await p.click('#save-record')
  await p.setViewportSize({ width: 844, height: 390 })
  await p.click('#shelf button[data-record="train/44"]')
  assert(
    await p.evaluate(() => {
      const print = document.querySelector('#print').getBoundingClientRect()
      return print.top >= document.querySelector('#crate form').getBoundingClientRect().bottom
    }),
  )
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 320, height: 568 })
  await p.waitForFunction(
    () => document.querySelector('.phone .player')?.getBoundingClientRect().bottom <= innerHeight,
  )
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320)
  console.log('Malformed storage, pending saves from a second tab and small screens')
}

test('Collect, store, replay and export sleeves', async () => {
  const browser = await launch()
  try {
    for (const test of [testCrate, testPendingSkip, testStorageFallback, testStorageUpdates]) {
      const mobile = test === testStorageFallback
      const p = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
        isMobile: mobile,
        hasTouch: mobile,
      })
      p.setDefaultTimeout(7500)
      await p.context().setOffline(true)
      const errors = []
      p.on('pageerror', (err) => errors.push(err.message))
      await test(p)
      assert.deepEqual(errors, [])
      await p.close()
    }
  } finally {
    await browser.close()
  }
})
