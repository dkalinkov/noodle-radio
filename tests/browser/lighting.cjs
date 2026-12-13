/* global active, ctx, generation, loaded, low, now, sampling */
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const url = playerUrl

async function checkDay(browser) {
  const page = await browser.newPage({
    timezoneId: 'America/New_York',
    viewport: { width: 1440, height: 900 },
  })
  await page.context().setOffline(true)
  // 23:59 in Tokyo. The listener crosses a local daylight saving boundary.
  await page.clock.install({ time: new Date('2026-03-07T14:59:30Z') })
  await page.clock.pauseAt(new Date('2026-03-07T14:59:59Z'))
  await page.goto(url + '?light=invalid')
  assert.equal(await page.getAttribute('#lighting', 'value'), 'auto')
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 11:59 PM')
  await page.clock.runFor(1000)
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 12:00 AM')
  // Sample the rendered colors just after each minute turns over.
  await page.evaluate(() => {
    const luminance = (rgb) => {
      const [r, g, b] = rgb.match(/\d+/g).map((s) => {
        const c = +s / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const root = document.documentElement
    const station = document.querySelector('nav button')
    window.day = []
    function sample() {
      const sky = getComputedStyle(root).backgroundColor
      const a = luminance(sky)
      const b = luminance(getComputedStyle(station).color)
      day.push({
        time: document.querySelector('.clock time').dateTime,
        scene: root.dataset.light,
        sky,
        contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      })
    }
    setTimeout(() => {
      sample()
      window.sampling = setInterval(sample, 60000)
    }, 500)
  })
  await page.clock.runFor(86400000)
  const day = await page.evaluate(() => {
    clearInterval(sampling)
    return window.day
  })
  assert.equal(day.length, 1440)
  for (const [minute, sample] of day.entries()) {
    assert.equal(sample.time, new Date(minute * 60000).toISOString().slice(11, 16))
    assert(sample.contrast >= 4.5, 'Station contrast at ' + sample.time)
  }
  assert.equal(day[0].sky, day.at(-1).sky)
  assert.deepEqual(
    [0, 7, 12, 17, 21].map((h) => day[h * 60].scene),
    ['night', 'morning', 'day', 'sunset', 'night'],
  )
  assert(new Set(day.map((sample) => sample.sky)).size > 200)
  console.log(
    'Tokyo clock and sky, 1440 minutes, minimum contrast',
    Math.min(...day.map((s) => s.contrast)).toFixed(2),
  )

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.fastForward('07:30:00')
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 12:00 AM')
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 7:30 AM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'morning')
  await page.locator('nav button').last().focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'lighting')
  await page.keyboard.press('End')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')
  await page.keyboard.press('Home')
  assert.equal(await page.getAttribute('html', 'data-light'), 'morning')
  await page.close()
}

async function checkLocal(browser) {
  const page = await browser.newPage({ timezoneId: 'America/New_York' })
  await page.context().setOffline(true)
  await page.clock.install({ time: new Date('2026-03-08T06:59:30Z') })
  await page.clock.pauseAt(new Date('2026-03-08T06:59:59Z'))
  await page.goto(url)
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 3:59 PM')
  await page.focus('#lighting')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.getAttribute('#lighting', 'value'), 'local')
  assert.equal(await page.textContent('.clock time'), 'Local, 1:59 AM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')
  // Spring forward, then let the local morning arrive while playback is idle.
  await page.clock.runFor(1000)
  assert.equal(await page.getAttribute('.clock time', 'datetime'), '03:00')
  assert.match(await page.getAttribute('#lighting', 'aria-label'), /Local, 3:00 AM/)
  await page.clock.fastForward('04:30:00')
  assert.equal(await page.textContent('.clock time'), 'Local, 7:30 AM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'morning')

  // A preview keeps the current clock. A new visit starts in Tokyo.
  await page.click('#lighting')
  await page.click('#sky-menu [value=night]')
  assert.equal(await page.textContent('.clock time'), 'Local, 7:30 AM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')
  await page.click('#lighting')
  await page.click('#sky-menu [value=local]')
  await page.reload()
  assert.equal(await page.getAttribute('#lighting', 'value'), 'auto')
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 8:30 PM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')
  await page.goto(url + '?light=morning')
  assert.equal(await page.textContent('.clock time'), 'Tokyo, 8:30 PM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'morning')
  await page.close()
}

async function checkPreviews(browser) {
  const page = await browser.newPage({
    timezoneId: 'Pacific/Auckland',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await page.clock.setFixedTime(new Date('2026-12-01T03:59:00Z'))
  await page.goto(url + '?station=lofi&seed=23&light=night&power=low')
  assert.equal(await page.getAttribute('#lighting', 'value'), 'night')
  await page.tap('.control')
  await page.waitForFunction(() => loaded && now)
  const start = await page.evaluate(() => ({ time: ctx.currentTime, generation }))
  for (const [scene, sky, clock] of [
    ['night', 'night', 'Tokyo, 12:59 PM'],
    ['local', 'sunset', 'Local, 4:59 PM'],
    ['morning', 'morning', 'Local, 4:59 PM'],
    ['sunset', 'sunset', 'Local, 4:59 PM'],
    ['day', 'day', 'Local, 4:59 PM'],
    ['auto', 'day', 'Tokyo, 12:59 PM'],
  ]) {
    await page.tap('#lighting')
    await page.tap('#sky-menu [value="' + scene + '"]')
    assert.equal(await page.getAttribute('#settings-lighting', 'value'), scene)
    assert.equal(await page.getAttribute('html', 'data-light'), sky)
    assert.equal(await page.textContent('.clock time'), clock)
    assert.equal(await page.textContent('h2'), 'Rain Notes')
    assert(
      await page.evaluate(() => {
        const bounds = (selector) => document.querySelector(selector).getBoundingClientRect()
        return (
          document.documentElement.scrollWidth === innerWidth &&
          bounds('.brand').right < bounds('.clock').left &&
          bounds('.clock').bottom <= bounds('nav').top &&
          bounds('.player').bottom <= innerHeight &&
          active &&
          low.checked
        )
      }),
    )
  }
  assert(
    await page.evaluate((start) => ctx.currentTime > start.time && generation === start.generation, start),
  )
  await page.tap('#info')
  await page.tap('label[for="station-looks"]')
  assert(await page.isVisible('.outfits > .lofi'))
  assert(await page.isVisible('.scenery > .lofi'))
  assert(await page.isChecked('#low'))
  await page.tap('label[for="station-looks"]')
  assert.equal(await page.isVisible('.outfits'), false)
  assert.equal(await page.isVisible('.scenery'), false)
  await page.click('#settings-lighting')
  await page.click('#sky-menu [value=local]')
  assert.equal(await page.getAttribute('#lighting', 'value'), 'local')
  assert.equal(await page.textContent('.clock time'), 'Local, 4:59 PM')
  await page.click('#settings-lighting')
  await page.click('#sky-menu [value=night]')
  assert.equal(await page.textContent('#lighting-choice'), 'Neon night')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')
  assert.equal(await page.textContent('.clock time'), 'Local, 4:59 PM')
  await page.tap('button[aria-label="Close settings and credits"]')
  assert(await page.evaluate((start) => active && generation === start.generation, start))
  await page.tap('.control')
  await page.close()
  console.log('Mobile previews, clock changes and uninterrupted playback with storage blocked')
}

test('Tokyo and local lighting across a full day, daylight saving and mobile previews', async () => {
  const browser = await launch()
  try {
    await checkDay(browser)
    await checkLocal(browser)
    await checkPreviews(browser)
  } finally {
    await browser.close()
  }
})

test('Open the illustrated time menus with touch and keyboard while offline', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ isMobile: true, hasTouch: true })
  await page.context().setOffline(true)
  await page.goto(url)

  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    for (const [id, value] of [
      ['lighting', 'night'],
      ['settings-lighting', 'auto'],
    ]) {
      if (id === 'settings-lighting') await page.tap('#info')
      const trigger = page.locator('#' + id)
      await trigger.locator('.picker-arrow').tap()
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
      const options = page.getByRole('menuitemradio')
      assert.equal(await options.count(), 6)
      const visible = await options.evaluateAll((items) =>
        items.every((option) => {
          const r = option.getBoundingClientRect()
          const icon = option.querySelector('svg').getBoundingClientRect()
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            icon.width >= 40 &&
            option.contains(document.elementFromPoint(r.x + 20, r.y + r.height / 2))
          )
        }),
      )
      assert(visible, id + ' placement at ' + width + ' × ' + height)
      await page.locator('#sky-menu [value="' + value + '"]').tap()
      assert.equal(await page.getAttribute('#lighting', 'value'), value)
      assert.equal(await page.getAttribute('#settings-lighting', 'value'), value)
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
      assert(await page.isHidden('#sky-menu'))
    }
    await page.tap('#settings-lighting')
    await page.keyboard.press('Escape')
    assert(await page.isVisible('#settings'))
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-lighting')
    await page.keyboard.press('Escape')
  }

  await page.tap('#lighting')
  await page.touchscreen.tap(10, 10)
  assert(await page.isHidden('#sky-menu'))
  await page.focus('#lighting')
  await page.keyboard.press('Space')
  await page.keyboard.press('End')
  assert.equal(await page.evaluate(() => document.activeElement.value), 'night')
  await page.keyboard.press('Escape')
  assert.equal(await page.getAttribute('#lighting', 'value'), 'auto')
  await page.keyboard.press('Enter')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  assert.equal(await page.textContent('#lighting-choice'), 'Neon night')
  assert.equal(await page.getAttribute('html', 'data-light'), 'night')

  await page.goto(url + '?light=day#lighting')
  await page.waitForSelector('#sky-menu [aria-checked="true"]:focus')
  assert.equal(await page.getByRole('menuitemradio', { checked: true }).getAttribute('value'), 'day')
  await page.click('#sky-menu hr')
  await page.keyboard.press('Escape')
  assert(await page.isHidden('#sky-menu'))
  assert.equal(await page.evaluate(() => document.activeElement.id), 'lighting')
  await page.keyboard.press('Enter')
  await page.keyboard.type('gold')
  await page.keyboard.press('Enter')
  assert.equal(await page.getAttribute('html', 'data-light'), 'sunset')
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.type('fo')
  assert.equal(await page.evaluate(() => document.activeElement.value), 'local')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await page.keyboard.type('pi')
  assert.equal(await page.evaluate(() => document.activeElement.value), 'day')
  await page.keyboard.press('Escape')
})
