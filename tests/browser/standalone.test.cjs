const { test } = require('node:test')
const assert = require('node:assert/strict')
const { launch, standaloneUrl } = require('./fixture.cjs')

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
