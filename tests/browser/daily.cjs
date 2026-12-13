/* global active, now, generation */
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { fileURLToPath } = require('node:url')
const { launch, playerUrl, standaloneUrl } = require('./fixture.cjs')

const host = 'https://radio.test/noodle-radio/'
async function listener(browser, timezoneId, time, width = 1280, height = 800) {
  const context = await browser.newContext({ timezoneId, viewport: { width, height }, hasTouch: true })
  const page = await context.newPage()
  page.setDefaultTimeout(7500)
  await context.setOffline(true)
  await context.route(host + '**', (r) =>
    r.fulfill({ path: fileURLToPath(playerUrl), contentType: 'text/html' }),
  )
  await page.clock.setFixedTime(new Date(time))
  return page
}

test('Two time zones share the same dated sleeve, song and one stamp per listener', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const time = '2028-02-28T15:01:00Z'
  const p = await listener(b, 'America/New_York', time)
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (url) => {
          window.copied = url
        },
      },
    }),
  )
  await p.goto(host + '?station=lofi&seed=23&light=local')
  await p.click('.control')
  await p.waitForFunction(() => now?.seed === 23)
  const before = await p.evaluate(() => generation)
  await p.click('#daily-open')
  const art = await p.innerHTML('#print')
  assert.match(art, /DAILY SPECIAL/)
  assert.match(art, /2028-02-29/)
  assert.equal(await p.textContent('#stamp-count'), '0 stamps')
  await p.click('#daily-copy')
  const url = await p.evaluate(() => window.copied)
  assert.equal(url, host + '#daily=2028-02-29')
  await p.click('#stamp-today')
  assert.equal(await p.evaluate(() => generation), before)
  assert.equal(await p.textContent('#stamp-count'), '1 stamp')
  assert.equal(await p.innerHTML('#shelf button'), art)
  const id = await p.getAttribute('#shelf button', 'data-record')
  assert(await p.isHidden('#stamp-today'))
  assert(await p.isVisible('#daily-open.stamped'))
  await p.reload()
  await p.click('#daily-open')
  assert(await p.isHidden('#stamp-today'))
  await p.click('#save-record')
  assert.equal(await p.textContent('#record-count'), '(0)')
  await p.reload()
  await p.click('#daily-open')
  await p.click('#stamps button')
  assert.equal(await p.innerHTML('#print'), art)
  assert.equal(await p.textContent('#stamp-count'), '1 stamp')
  const phone = await listener(b, 'Pacific/Auckland', time, 320, 568)
  await phone.goto(url)
  await phone.waitForSelector('#stamp-today')
  assert.equal(await phone.evaluate(() => active), false)
  assert.equal(await phone.getAttribute('.cover', 'data-record'), id)
  assert.equal(await phone.innerHTML('#print'), art)
  assert.equal(await phone.locator('#crate').evaluate((e) => e.scrollWidth - e.clientWidth), 0)
  await phone.tap('#stamp-today')
  assert.equal(await phone.textContent('#stamp-count'), '1 stamp')
  await phone.tap('#record-play')
  await phone.waitForFunction((seed) => now?.seed === seed, Number(id.split('/')[1]))
  assert.equal(await phone.innerHTML('.sleeve'), art)
  await phone.tap('.list')
  await phone.waitForFunction((seed) => now && now.seed !== seed, Number(id.split('/')[1]))
  assert.equal(new URL(phone.url()).hash, '')
})

test('Tokyo midnight keeps the inspected record pinned, rotates six stations and opens a second card', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage({ timezoneId: 'America/New_York', viewport: { width: 375, height: 720 } })
  await p.context().setOffline(true)
  await p.clock.install({ time: new Date('2026-12-29T14:59:30Z') })
  await p.clock.pauseAt(new Date('2026-12-29T14:59:59Z'))
  await p.goto(standaloneUrl + '?light=local#daily')
  const first = await p.innerHTML('#print')
  assert.match(first, /2026-12-29/)
  const press = (selector) => p.locator(selector).evaluate((el) => el.click())
  const stations = new Set()
  for (let i = 0; i < 7; i++) {
    if (i) {
      const cover = await p.innerHTML('#print')
      await p.clock.fastForward(i === 1 ? 1000 : 86400000)
      assert.equal(await p.innerHTML('#print'), cover)
      assert(await p.isHidden('#stamp-today'))
      assert(await p.isVisible('#back-today'))
      await press('#back-today')
      assert(await p.isVisible('#stamp-today'))
    }
    await press('#stamp-today')
    stations.add((await p.textContent('#record-station')).split(' · ')[0])
    if (i === 5) assert.equal(stations.size, 6)
  }
  assert.equal(await p.textContent('#stamp-count'), '7 stamps')
  assert.equal(await p.locator('#stamps button').count(), 1)
  await press('#older-stamps')
  assert.equal(await p.locator('#stamps button').count(), 6)
  await press('#stamps button:first-child')
  assert.equal(await p.innerHTML('#print'), first)
  assert(await p.isHidden('#stamp-today'))
  await press('#back-today')
  assert.match(await p.innerHTML('#print'), /2027-01-04/)
})

test('Offline stamps survive blocked storage for this tab, and old links cannot earn stamps', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await listener(b, 'Europe/Sofia', '2027-03-01T04:30:00Z', 390, 760)
  await p.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw Error('Storage disabled')
      },
    })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await p.goto(standaloneUrl + '#daily=2027-02-28')
  await p.waitForSelector('#back-today')
  assert(await p.isHidden('#stamp-today'))
  await p.tap('#daily-copy')
  assert.equal(await p.inputValue('#daily-url'), 'https://noodle.ntropic-labs.com/#daily=2027-02-28')
  await p.tap('#back-today')
  assert(await p.isHidden('#daily-url'))
  await p.tap('#stamp-today')
  assert.match(await p.textContent('#stamp-note'), /only in this tab/)
  await p.keyboard.press('Escape')
  await p.tap('#daily-open')
  assert.equal(await p.textContent('#stamp-count'), '1 stamp')
  assert.equal(await p.textContent('#record-count'), '(1)')
  await p.keyboard.press('Escape')
  for (const hash of ['#daily=2027-02-29', '#daily=2027-03-02', '#daily=not-a-date']) {
    await p.goto(standaloneUrl + '?station=lofi&seed=23' + hash)
    assert(await p.isHidden('#crate'))
    assert.equal(await p.textContent('h2'), 'Rain Notes')
  }
})

test('Two open crates share stamps and recover from invalid stored data', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await listener(b, 'UTC', '2026-12-01T06:00:00Z')
  await p.goto(host)
  await p.evaluate(() => localStorage.setItem('noodle-stamps-v1', '[null,-1,0,9.3,"12",999999]'))
  const other = await p.context().newPage()
  other.setDefaultTimeout(5000)
  await other.goto(host + '#daily')
  await p.click('#daily-open')
  assert.equal(await p.textContent('#stamp-count'), '0 stamps')
  await other.click('#stamp-today')
  await p.waitForSelector('#stamps button')
  await p.waitForSelector('#shelf button')
  assert.equal(await p.textContent('#stamp-count'), '1 stamp')
  assert(await p.isHidden('#stamp-today'))
  assert.equal(await p.textContent('#record-count'), '(1)')
})

test('Backward clocks, same-tab links, double taps, wallpapers, focus and narrow cards stay intact', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await listener(b, 'UTC', '2026-12-14T06:00:00Z', 320, 568)
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (url) => {
          window.copied = url
        },
      },
    }),
  )
  // Opening a new dated link in the same tab updates the open crate, Copy link and playback.
  await p.goto(host + '#daily=2026-12-13')
  await p.waitForSelector('#edition')
  assert.match(await p.textContent('#edition'), /2026|13 Dec 2026/)
  await p.goto(host + '#daily=2026-12-14')
  await p.waitForFunction(() => document.querySelector('#edition').textContent.includes('14 Dec 2026'))
  await p.click('#daily-copy')
  assert.equal(await p.evaluate(() => window.copied), host + '#daily=2026-12-14')
  // Double-tapping Stamp card at the same spot must not unsave the newly saved record.
  const box = await p.locator('#stamp-today').boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await p.touchscreen.tap(x, y)
  await p.touchscreen.tap(x, y)
  assert.equal(await p.textContent('#stamp-count'), '1 stamp')
  assert.equal(await p.textContent('#record-count'), '(1)')
  // Focus stays on the stamp button across visibility/storage refreshes.
  await p.locator('#stamps button').first().focus()
  await p.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'noodle-stamps-v1' })))
  assert(await p.evaluate(() => document.activeElement?.closest('#stamps')?.id === 'stamps'))
  // Closing Wallpapers keeps the Daily Special URL in the address bar.
  await p.keyboard.press('Escape')
  await p.tap('#wallpapers-open')
  await p.waitForSelector('#wallpapers[open]')
  await p.keyboard.press('Escape')
  assert.equal(p.url(), host + '#daily=2026-12-14')
  // Another open dialog blocks a same-tab daily hash link from stacking modals.
  await p.tap('#info')
  await p.evaluate(() => {
    location.hash = '#daily=2026-12-12'
  })
  assert(await p.isVisible('#settings'))
  assert(await p.isHidden('#crate'))
  await p.keyboard.press('Escape')
  // A backward clock correction must not discard previously earned stamps when stamping again.
  await p.clock.setFixedTime(new Date('2026-12-13T04:30:00Z'))
  await p.tap('#daily-open')
  await p.tap('#stamp-today')
  await p.clock.setFixedTime(new Date('2026-12-14T06:00:00Z'))
  await p.reload()
  await p.waitForSelector('#stamp-count')
  assert.equal(await p.textContent('#stamp-count'), '2 stamps')
  // Four-digit blank slot numbers fit on a 320px phone without overflowing #stamps.
  await p.keyboard.press('Escape')
  await p.evaluate(() => {
    localStorage.setItem('noodle-stamps-v1', JSON.stringify(Array.from({ length: 1000 }, (_, i) => i + 1)))
  })
  await p.tap('#daily-open')
  assert.equal(
    await p.evaluate(() => {
      const box = document.querySelector('#stamps')
      const crate = document.querySelector('#crate')
      return box.scrollWidth - box.clientWidth + (crate.scrollWidth - crate.clientWidth)
    }),
    0,
  )
})
