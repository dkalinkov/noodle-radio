const assert = require('node:assert/strict')
const { readFileSync, readdirSync } = require('node:fs')
const { createServer } = require('node:http')
const { once } = require('node:events')
const { test } = require('node:test')
const { launch } = require('./fixture.cjs')
const serve = require('../../serve.cjs')

const files = readdirSync('assets/wallpapers', { recursive: true }).filter((path) =>
  /\.(webp|png)$/.test(path),
)

test('The Worker forwards the complete gallery to Pages and keeps listening parameters local', async (t) => {
  const pages = 'https://dkalinkov.github.io/noodle-radio/'
  const { default: worker } = await import('../../tools/cloudflare/radio.mjs')
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null))
  const request = (path, method = 'GET') =>
    worker.fetch(new Request('https://noodle.ntropic-labs.com/' + path + '?station=lofi', { method }))
  for (const file of ['', 'index.html', ...files.map((file) => 'wallpapers/' + file)]) {
    assert.equal((await request(file)).status, 200)
    assert.equal(fetch.mock.calls.at(-1).arguments[0], pages + (file === 'index.html' ? '' : file))
  }
  assert.equal((await request('wallpapers/' + files[0], 'HEAD')).status, 200)
  assert.equal(fetch.mock.calls.at(-1).arguments[1].method, 'HEAD')
  assert.equal((await request('wallpapers/' + files[0], 'POST')).status, 405)
  for (const path of ['src/player/index.html', 'wallpapers/previews/other.html', 'wallpapers/other.png']) {
    assert.equal((await request(path)).status, 404)
  }
})

test('Wallpaper previews load on demand and all original downloads work under a Pages subpath', async (t) => {
  const requests = []
  const server = createServer((req, res) => {
    if (req.url === '/favicon.ico') return res.writeHead(204).end()
    if (!req.url.startsWith('/noodle-radio/')) return res.writeHead(404).end()
    req.url = req.url.slice('/noodle-radio'.length)
    if (req.url.startsWith('/wallpapers/')) requests.push(req.url)
    return serve(req, res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const pages = `http://127.0.0.1:${server.address().port}/noodle-radio/`
  const browser = await launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const radio = pages + '?station=lofi&seed=23&light=day'
  await page.goto(radio)
  await page.tap('.control')
  await page.waitForSelector('.timeline:not([hidden])')
  assert.deepEqual(requests, [])
  const before = await page.textContent('.elapsed')
  await page.tap('#wallpapers-open')
  await page.waitForSelector('#wallpapers[open]')
  assert.equal(page.url(), radio + '#wallpapers')
  const linked = new Set()
  for (const layout of ['mascot', 'poster']) {
    await page.tap(`[name=layout][value=${layout}]`)
    const scenes = page.locator('#wallpaper-scenes input')
    assert.equal(await scenes.count(), 8)
    for (const scene of await scenes.all()) {
      await scene.tap()
      const { preview, downloads } = await page.evaluate(async () => {
        const image = document.querySelector('#wallpaper-preview')
        await image.decode()
        return {
          preview: image.src,
          downloads: [...document.querySelectorAll('#wallpapers a[download]')].map((a) => a.href),
        }
      })
      const stem = preview.split('/').pop().replace('.webp', '')
      assert.equal(preview, pages + 'wallpapers/previews/' + stem + '.webp')
      linked.add('previews/' + stem + '.webp')
      for (const [i, size] of ['1920x1200', '2560x1600'].entries()) {
        const file = `${size}/${layout}/${stem}.png`
        assert.equal(downloads[i], pages + 'wallpapers/' + file)
        linked.add(file)
        const png = readFileSync('dist/wallpapers/' + file)
        assert.deepEqual(png, readFileSync('assets/wallpapers/' + file))
        assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), size)
      }
    }
  }
  assert.deepEqual(linked, new Set(files))
  assert(requests.every((path) => path.endsWith('.webp')))
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#wallpapers a:last-child')])
  assert.deepEqual(
    readFileSync(await download.path()),
    readFileSync('assets/wallpapers/2560x1600/poster/08-last-train-poster.png'),
  )
  await page.waitForFunction((time) => document.querySelector('.elapsed').textContent !== time, before)
  assert.equal(await page.textContent('h2'), 'Rain Notes')
  assert(await page.isVisible('.playing'))
  await page.keyboard.press('Escape')
  await page.waitForURL(radio)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'wallpapers-open')
  await page.goto(radio + '#wallpapers')
  await page.reload()
  await page.waitForSelector('#wallpapers[open]')
  await page.focus('[name=scene]:checked')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.textContent('#wallpaper-name'), 'Classic night')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    assert(
      await page
        .locator('#wallpapers')
        .evaluate((d) => d.scrollWidth === d.clientWidth && d.scrollHeight === d.clientHeight),
      'Gallery should fit at ' + width + ' × ' + height,
    )
  }
  await page.tap('#wallpapers form button')
  await page.waitForURL(radio)
  assert.deepEqual(errors, [])
})
