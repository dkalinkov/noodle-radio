/* global active, live, now, selected */
const { test } = require('node:test')
const { fileURLToPath } = require('node:url')
const assert = require('node:assert/strict')
const { launch, playerUrl, standaloneUrl } = require('./fixture.cjs')

test('Build, reorder, share and play a mixtape on another device', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const errors = []
  async function device(width, height) {
    const p = await b.newPage({ viewport: { width, height }, hasTouch: true })
    p.on('pageerror', (e) => errors.push(e.message))
    await p.context().setOffline(true)
    await p.route('https://radio.test/**', (route) =>
      route.fulfill({ path: fileURLToPath(playerUrl), contentType: 'text/html' }),
    )
    p.setDefaultTimeout(7500)
    return p
  }
  const p = await device(1280, 800)
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (url) => {
          window.copied = url
        },
      },
    })
  })
  for (const query of ['vaporwave&seed=30', 'techno&seed=12', 'lofi&seed=23']) {
    await p.goto('https://radio.test/?station=' + query)
    await p.click('.cover')
    await p.click('#save-record')
  }
  await p.click('#open-tapes')
  const name = 'Midnight & 東京 + <b>🍜</b>'
  await p.fill('#tape-name', name)
  await p.click('#pick-records')
  await p.click('[aria-label="Add Turbo Hook"]')
  await p.click('[aria-label="Add Crystal Suite"]')
  await p.click('[aria-label="Add Rain Notes"]')
  await p.click('#pick-records')
  await p.click('[aria-label="Move Crystal Suite up"]')
  await p.locator('[aria-label="Remove Rain Notes"]').last().click()
  await p.click('#finish-tape')
  const art = await p.innerHTML('#cassette')
  assert.equal(await p.textContent('#tape-title'), name)
  assert.equal(await p.locator('#tapes b').count(), 0)
  await p.click('#copy-tape')
  const url = await p.evaluate(() => window.copied)
  assert.match(url, /^https:\/\/radio.test\/#tape=1\.3n\.4u\.5c&name=/)
  await p.reload()
  await p.click('.cover')
  await p.click('#open-tapes')
  assert.equal(await p.innerHTML('#cassette'), art)
  await p.click('#edit-tape')
  await p.fill('#tape-name', 'New name')
  await p.click('#finish-tape')
  assert.equal(await p.locator('#tape-shelf button').count(), 1)
  await p.click('#remove-tape')
  await p.click('#remove-tape')
  assert.equal(await p.evaluate(() => localStorage.getItem('noodle-tapes-v1')), '[]')

  const phone = await device(320, 568)
  await phone.goto(url)
  await phone.waitForSelector('#tape-title')
  assert.equal(await phone.innerHTML('#cassette'), art)
  assert.equal(await phone.evaluate(() => active), false)
  assert.equal(await phone.locator('#crate').evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await phone.tap('#keep-tape')
  assert.equal(await phone.locator('#tape-shelf button').count(), 1)
  await phone.tap('#play-tape')
  const check = async (position, channel, seed) => {
    await phone.waitForFunction((i) => now?.tapeIndex === i, position)
    assert.deepEqual(await phone.evaluate(() => [selected, now.channel, now.seed]), [channel, channel, seed])
    assert.equal(phone.url(), url)
    assert.match(await phone.textContent('.track p'), new RegExp('Tape ' + (position + 1) + '/3'))
  }
  await check(0, 3, 23)
  await phone.tap('.list')
  await check(1, 4, 30)
  await phone.tap('.control')
  await phone.tap('.control')
  await phone.tap('.again')
  await check(1, 4, 30)
  await phone.tap('.list')
  await check(2, 5, 12)
  await phone.tap('.list')
  await check(0, 3, 23)
  await phone.tap('.live')
  await phone.waitForFunction(() => live && now?.utc)
  assert.equal(new URL(phone.url()).hash, '')
  await phone.tap('.cover')
  await phone.tap('#open-tapes')
  await phone.tap('[aria-label="Play Turbo Hook"]')
  await check(2, 5, 12)
  await phone.tap('nav button[data-id="5"]')
  await phone.waitForFunction(() => now && now.tapeIndex === undefined)
  assert.equal(new URL(phone.url()).hash, '')
  assert.deepEqual(errors, [])
})

test('Standalone tapes handle blocked storage, clipboard and invalid links', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage()
  await p.context().setOffline(true)
  await p.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('disabled')
      },
    })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  for (const bad of ['2.3n', '1.6n', '1.3zzzzzzz', '1.', '1' + '.3n'.repeat(25)]) {
    await p.goto(standaloneUrl + '?station=lofi&seed=23&case=' + bad + '#tape=' + bad + '&name=test')
    assert.equal(await p.textContent('h2'), 'Rain Notes')
    assert(await p.isHidden('#crate'))
  }
  await p.goto(standaloneUrl + '#tape=1.00.51z141z3&name=Mix')
  await p.click('#keep-tape')
  assert.match(await p.textContent('#tape-note'), /only in this tab/)
  await p.click('#copy-tape')
  assert.equal(
    await p.inputValue('#tape-link'),
    'https://noodle.ntropic-labs.com/#tape=1.00.51z141z3&name=Mix',
  )
  await p.keyboard.press('Escape')
  await p.click('.cover')
  await p.click('#open-tapes')
  assert.equal(await p.locator('#tape-shelf button').count(), 1)
  // Reaching the track limit with an empty name moves focus to the name input.
  await p.click('#edit-tape')
  await p.fill('#tape-name', '')
  await p.click('#pick-records')
  assert(await p.locator('#tape-tracks.picking').isVisible())
  for (let i = 0; i < 22; i++) await p.locator('#tape-tracks button').first().click()
  assert.equal(await p.evaluate(() => document.activeElement.id), 'tape-name')
  await p.keyboard.press('Escape')
  // A hash link never opens the crate over another open modal dialog.
  await p.click('#info')
  await p.evaluate(() => {
    location.hash = '#tape=1.3n&name=Blocked'
  })
  assert(await p.isVisible('#settings'))
  assert(await p.isHidden('#crate'))
})

test('Remixing an unsaved shared tape preserves a copy saved elsewhere', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage()
  await p.context().setOffline(true)
  await p.goto(playerUrl + '#tape=1.3n&name=Original')
  await p.waitForSelector('#tape-title')
  await p.evaluate(() => {
    localStorage.setItem('noodle-tapes-v1', JSON.stringify(['tape=1.3n&name=Original']))
  })
  await p.click('#edit-tape')
  await p.fill('#tape-name', 'Remix')
  await p.click('#finish-tape')
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('noodle-tapes-v1')))
  assert.deepEqual(stored, ['tape=1.3n&name=Original', 'tape=1.3n&name=Remix'])
})
