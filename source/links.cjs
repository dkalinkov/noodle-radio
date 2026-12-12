const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const page = process.argv[2] || require('node:url').pathToFileURL(process.cwd() + '/Noodle-Radio.html').href
;(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu'] })
  try {
    const p = await b.newPage()
    if (page.startsWith('file:')) await p.context().setOffline(true)
    const errors = []
    p.on('pageerror', (err) => errors.push(err.message))
    for (const [ch, station, seed] of [
      [3, 'lofi', 23],
      [4, 'vaporwave', 30],
      [5, 'techno', 12],
      [3, 'lofi', 0],
    ]) {
      await p.goto(page + '?station=' + station + '&seed=' + seed)
      await p.click('.control')
      await p.waitForFunction(() => loaded && now && ctx.currentTime - now.start > 0.6, undefined, {
        timeout: 6000,
      })
      const track = await p.evaluate(() => now)
      assert.equal(track.channel, ch)
      assert.equal(track.seed, seed)
      assert.equal(track.title, await p.textContent('h2'))
      console.log(page, station, seed, track.title)
    }
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
