const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { launch, standaloneUrl } = require('./fixture.cjs')

test('The shop renders and accepts Play before the sample banks arrive', async (t) => {
  const html = readFileSync(new URL(standaloneUrl), 'utf8')
  const split = html.indexOf('<script type="text/plain" id="takes">')
  assert(split > 0)
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kathmandu' })
  await page.clock.setFixedTime(new Date('2026-03-07T01:45:00Z'))
  await page.context().setOffline(true)
  await page.route('http://noodle.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  )
  await page.goto('http://noodle.test/?station=lofi&seed=23&light=local')
  // Keep the HTML parser open between the two chunks of the real release.
  await page.evaluate(
    (first) => {
      document.open()
      document.write(first)
    },
    html.slice(0, split),
  )
  assert.equal(await page.evaluate(() => document.readyState), 'loading')
  assert.equal(await page.locator('#takes').count(), 0)
  assert.equal(await page.locator('.phone nav button').count(), 6)
  assert.equal(await page.textContent('.clock time'), 'Local, 7:30 AM')
  assert.equal(await page.getAttribute('html', 'data-light'), 'morning')
  assert(await page.getAttribute('#burst', 'd'))
  await page.click('.control', { timeout: 3000 })
  assert.equal(await page.textContent('.track p'), 'Tuning in…')
  await page.evaluate((last) => {
    document.write(last)
    document.close()
  }, html.slice(split))
  await page.waitForSelector('.timeline:not([hidden])', { timeout: 7500 })
  assert.equal(await page.textContent('h2'), 'Rain Notes')
  assert.equal(await page.locator('nav button').count(), 6)
})

test('The release HTML plays offline with no test hooks or external requests', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    if (!req.url().startsWith(standaloneUrl) && !/^(data|blob):/.test(req.url())) errors.push(req.url())
  })
  await page.goto(standaloneUrl + '?station=lofi&seed=23&light=night')
  assert(await page.isHidden('#wallpapers-open'))
  assert.equal(await page.textContent('h2'), 'Rain Notes')
  assert.equal(await page.evaluate(() => 'syncTrack' in window || 'loadInstruments' in window), false)
  await page.tap('.control')
  await page.waitForFunction(() => document.querySelector('.elapsed').textContent === '0:01')
  await page.tap('.control')
  await page.waitForSelector('.control[aria-label="Play"]')
  await page.tap('.cover')
  assert.equal(await page.textContent('#record-name'), 'Rain Notes')
  assert.deepEqual(errors, [])
})

test('Settings and credits work offline on small screens with the original notices intact', async (t) => {
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  })
  await page.context().setOffline(true)
  const requests = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url())
  })
  await page.goto(standaloneUrl)
  await page.tap('#info')
  assert.equal(await page.getAttribute('#settings-lighting', 'value'), 'auto')
  assert.equal(await page.isChecked('#station-looks'), false)
  await page.tap('#credits-tab')
  await page.tap('#notices summary')
  await page.waitForFunction(() => document.querySelector('#notices pre').textContent.length > 0)

  const asset = (path) =>
    readFileSync(new URL('../assets/' + path, standaloneUrl), 'utf8').replaceAll('\r\n', '\n')
  const sources = {
    'session-credits': asset('samples/credits.txt') + '\n' + asset('samples/takes.txt'),
    'jtd-license': asset('licenses/jtd.LICENSE'),
    'tonal-license': asset('licenses/tonal.LICENSE'),
  }
  for (const font of ['archivo', 'bricolage-grotesque', 'noto-sans-jp', 'shrikhand']) {
    sources['font-' + font] = asset('fonts/' + font + '-LICENSE.txt')
  }
  for (const [id, source] of Object.entries(sources)) {
    await page.selectOption('#notice', id)
    assert.equal(await page.textContent('#notices pre'), source)
    assert(await page.locator('#credits').evaluate((panel) => panel.scrollWidth === panel.clientWidth))
  }

  await page.setViewportSize({ width: 568, height: 320 })
  await page.locator('#credits').evaluate((e) => (e.scrollTop = e.scrollHeight))
  assert(
    await page.locator('#notice').evaluate((picker) => {
      const rect = picker.getBoundingClientRect()
      return document.elementFromPoint(rect.x + 10, rect.y + 10) === picker
    }),
  )
  await page.selectOption('#notice', 'tonal-license')
  assert(
    await page.locator('#notices pre').evaluate((text) => text.getBoundingClientRect().top < innerHeight),
  )
  await page.tap('#settings-tab')
  assert(await page.isVisible('#preferences'))
  await page.tap('button[aria-label="Close settings and credits"]')
  assert(await page.isHidden('#settings'))
  assert.deepEqual(requests, [])
})
