/* global ahead, ctx, loaded, now */
// Real-time, offline playback. PSS and process CPU are Linux-specific.
// CPU sums all processes in this isolated Chromium instance, not the host.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const seconds = Number(process.argv[2] || 24)
const here = process.argv[3] || '../../previous/ensemble/Noodle-Radio.html'
async function profile(file, low = false) {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    args: ['--disable-gpu'],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
    const cdp = await b.newBrowserCDPSession()
    await p.context().setOffline(true)
    await p.goto(
      pathToFileURL(path.resolve(file)).href + '?station=vaporwave&seed=30' + (low ? '&power=low' : ''),
    )
    const memory = async () => {
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
      let pss = 0
      for (const { id, type } of processInfo) {
        if (type !== 'renderer') continue
        try {
          pss += Number(fs.readFileSync('/proc/' + id + '/smaps_rollup', 'utf8').match(/^Pss:\s+(\d+)/m)[1])
        } catch {}
      }
      return Math.round(pss / 1024)
    }
    const cpu = async () => {
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
      return processInfo.reduce((sum, o) => sum + o.cpuTime, 0)
    }
    await p.waitForTimeout(1000)
    const cold = await memory()
    const init = performance.now()
    await p.click('.control')
    await p.waitForFunction(() => loaded && now)
    const startup = Math.round(performance.now() - init)
    await p.waitForTimeout(1300)
    const queue = await p.evaluate(() => ahead - ctx.currentTime)
    const mem = [await memory()]
    const start = performance.now(),
      a = await cpu()
    for (let i = 0; i < seconds; i++) {
      await p.waitForTimeout(1000)
      mem.push(await memory())
    }
    const listening = (100000 * ((await cpu()) - a)) / (performance.now() - start)
    await p.click('.control')
    await p.waitForTimeout(900)
    const pause = await cpu()
    await p.waitForTimeout(3000)
    console.log({
      file,
      low,
      startup,
      queue: +queue.toFixed(2),
      cold,
      mem,
      mean: Math.round(mem.reduce((x, y) => x + y) / mem.length),
      peak: Math.max(...mem),
      cpuPercentOneCore: +listening.toFixed(2),
      pausedPercent: +((100 * ((await cpu()) - pause)) / 3).toFixed(2),
    })
  } finally {
    await b.close()
  }
}
;(async () => {
  if (here !== 'skip') await profile(here)
  await profile('Noodle-Radio.html')
  await profile('Noodle-Radio.html', true)
})().catch((err) => {
  console.error(err)
  process.exit(1)
})
