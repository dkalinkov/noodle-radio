/* global $, ahead, bar, busy, ctx, generation, job, joins, listeningTime, live, loaded, now, pending, scope, selected, sentEarly, sources, syncTrack, timeline, ui, utcFrame */
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { launch, playerUrl } = require('./fixture.cjs')
const {
  SR,
  broadcastAt,
  broadcastHour,
  broadcastSong,
  hourFrames,
  successor,
} = require('../../.cache/test/engine.cjs')
const url = playerUrl
const midnight = Date.parse('2027-01-01T00:00:00Z')
const frame = (ms) => ms * (SR / 1000)

function schedule() {
  const hour = frame(midnight) / hourFrames
  for (let ch = 0; ch < 6; ch++) {
    for (let h = hour - 24; h < hour + 24; h++) {
      const lineup = broadcastHour(ch, h)
      assert.equal(lineup.length, 15)
      let cursor = h * hourFrames
      for (const slot of lineup) {
        assert.equal(slot.start, cursor)
        const seconds = (slot.end - slot.start) / SR
        assert(seconds > 180 && seconds < 300)
        if (h === hour) {
          const song = broadcastSong(slot)
          assert.equal(song.meta.duration, seconds)
          assert(Math.abs(song.stretch - 1) < 0.004)
          assert.equal(song.bars.reduce((sum, b) => sum + b.frames, 0) - song.fade, slot.end - cursor)
          assert.equal(broadcastAt(ch, cursor).seed, slot.seed)
          assert.equal(broadcastAt(ch, slot.end - 1).seed, slot.seed)
        }
        cursor = slot.end
      }
      assert.equal(cursor, (h + 1) * hourFrames)
    }
  }
  console.log('48 hours on six stations, gapless UTC boundaries, 90 complete scores')
}

async function listener(browser, mobile, errors) {
  const p = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    timezoneId: mobile ? 'Asia/Tokyo' : 'America/Los_Angeles',
    hasTouch: mobile,
    isMobile: mobile,
  })
  p.setDefaultTimeout(7500)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  await p.context().setOffline(true)
  await p.addInitScript(() => {
    // Change only wall time. Audio, synthesis, output timestamps and timers
    // use their real clocks. Capture the offset actually sent to Web Audio.
    const real = Date.now
    window.shift = 0
    Date.now = () => real() + window.shift
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when, offset) {
      if (!window.joins) window.joins = {}
      window.joins[generation] ??= {
        when,
        offset,
        frames: this.buffer.length,
        barOffset: pending.at(-1).offset,
      }
      return start.call(this, when, offset)
    }
  })
  return p
}

async function synced(p, channel, checkJoin = false) {
  await p.waitForFunction((ch) => live && loaded && now?.channel === ch && !busy, channel)
  const info = await p.evaluate(() => {
    syncTrack()
    const time = listeningTime()
    const clock = Date.now()
    const bounds = (selector) => document.querySelector(selector).getBoundingClientRect()
    return {
      clock,
      now,
      bar,
      generation,
      joined: joins[generation],
      elapsed: time - now.start,
      cover: $('.cover').dataset.record,
      song: $('h2').textContent,
      active: $('.live').getAttribute('aria-pressed'),
      fits:
        document.documentElement.scrollWidth === innerWidth &&
        bounds('.wave').right < (ui.classList.contains('phone') ? bounds('.vol') : bounds('.live')).left &&
        bounds('.player').bottom <= innerHeight,
    }
  })
  const slot = broadcastAt(channel, frame(info.clock))
  const error = info.elapsed - (frame(info.clock) - slot.start) / SR
  assert.equal(info.now.seed, slot.seed)
  assert.equal(info.now.utc, slot.start)
  assert.equal(info.song, slot.title)
  assert.equal(info.cover.split('/')[1], String(slot.seed))
  assert.equal(info.active, 'true')
  assert(info.fits)
  assert(Math.abs(error) < 0.18, 'Offset from UTC ' + error)
  if (checkJoin) {
    const { when, offset, frames, barOffset } = info.joined
    assert(offset >= 0 && offset < frames / SR)
    assert(Math.abs(when - info.now.start - barOffset / SR - offset) < 0.001)
  }
  return { ...info, error }
}

async function listenTogether(browser) {
  const errors = []
  const a = await listener(browser, false, errors)
  const b = await listener(browser, true, errors)
  await a.goto(url + '?station=lofi&seed=23&live=1')
  assert.equal(await a.textContent('h2'), 'Rain Notes')
  await b.goto(url + '?station=lofi&live=1&power=low')
  const shift = midnight + 126000 - Date.now()
  await Promise.all(
    [a, b].map((p) =>
      p.evaluate((offset) => {
        window.shift = offset
        window.dispatchEvent(new Event('pageshow'))
      }, shift),
    ),
  )
  assert.equal(await b.textContent('h2'), broadcastAt(3, frame(midnight + 126000)).title)
  await a.click('.live')
  const first = await synced(a, 3, true)
  assert(first.elapsed > 125 && first.bar.index > 20)
  await a.click('#lighting')
  await a.click('#sky-menu [value=local]')
  assert.match(await a.textContent('.clock time'), /^Local, /)
  await a.waitForTimeout(650)
  await b.tap('.control')
  const second = await synced(b, 3, true)
  const earlier = await synced(a, 3)
  assert.equal(earlier.generation, first.generation)
  assert.equal(second.now.seed, earlier.now.seed)
  assert(Math.abs(second.error - earlier.error) < 0.12)
  assert(await b.evaluate(() => ui.classList.contains('low') && !document.querySelector('.mascot.dancing')))
  console.log(
    'Staggered offline joins in two time zones, difference in ms',
    Math.round(1000 * Math.abs(second.error - earlier.error)),
  )

  await b.tap('.control')
  await b.waitForFunction(() => ctx.state === 'suspended')
  const preview = await b.evaluate(() => {
    window.shift += 420000
    window.dispatchEvent(new Event('pageshow'))
    const resume = ctx.resume.bind(ctx)
    ctx.resume = async () => {
      await new Promise((resolve) => setTimeout(resolve, 270))
      return resume()
    }
    const send = job.postMessage.bind(job)
    window.sentEarly = false
    job.postMessage = (...args) => {
      if (ctx.state !== 'running') window.sentEarly = true
      return send(...args)
    }
    return {
      title: $('h2').textContent,
      hidden: timeline.hidden,
      expected: broadcastAt(selected, utcFrame()).title,
    }
  })
  assert(preview.hidden)
  assert.equal(preview.title, preview.expected)
  await b.tap('.control')
  const resumed = await synced(b, 3)
  assert.notEqual(resumed.now.seed, first.now.seed)
  assert.equal(await b.evaluate(() => sentEarly), false)
  // Simulate a device that suspended the audio clock while the tab was hidden.
  await a.evaluate(async () => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await ctx.suspend()
    window.shift += 420000
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await a.waitForFunction((id) => generation !== id, first.generation)
  assert.equal((await synced(a, 3)).now.seed, resumed.now.seed)

  // The device can resume autonomously without a visibility event or redraw.
  // Check the queued audio before any foreground callback could repair it.
  await a.evaluate(async () => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await ctx.suspend()
  })
  await a.waitForFunction(() => sources.size === 0 && !loaded)
  await a.evaluate(async () => {
    window.shift += 420000
    await ctx.resume()
  })
  await a.waitForFunction(() => loaded && !busy && listeningTime() >= joins[generation].when)
  const hidden = await a.evaluate(() => ({
    seed: (now ?? pending[0].track).seed,
    frame: utcFrame(),
    generation,
  }))
  assert.equal(hidden.seed, broadcastAt(3, hidden.frame).seed)
  await a.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal((await synced(a, 3, true)).generation, hidden.generation)
  // Hold a real refill until the speaker queue has run dry. Check the
  // returned bar against UTC independently of the song start timestamp.
  const stalled = await a.evaluate(() => {
    const receive = job.onmessage
    job.onmessage = (event) => {
      job.onmessage = receive
      setTimeout(() => receive(event), (ahead - ctx.currentTime + 0.7) * 1000)
    }
    return generation
  })
  await a.waitForFunction((id) => generation > id && loaded && now, stalled, { timeout: 15000 })
  const caughtUp = await synced(a, 3)
  const actual = caughtUp.bar.offset / SR + caughtUp.elapsed + caughtUp.now.start - caughtUp.bar.start
  assert(Math.abs(actual - (frame(caughtUp.clock) - caughtUp.now.utc) / SR) < 0.18)
  console.log('Delayed device resume, paused live preview and underrun recovery')
  for (const ch of [0, 1, 2, 4, 5]) {
    await a.click('nav button[data-id="' + ch + '"]')
    await synced(a, ch)
  }
  const last = await synced(a, 5)
  await a.click('.cover')
  await a.click('#save-record')
  await a.click('#record-play')
  await a.waitForFunction(() => !live && now && bar.index === 0)
  assert.equal(await a.evaluate(() => now.seed), last.now.seed)
  await a.click('.live')
  const back = await synced(a, 5)
  await a.click('.list')
  await a.waitForFunction(() => !live && now)
  assert.equal(await a.evaluate(() => now.seed), successor(back.now))
  await a.click('.live')
  const privateCopy = await synced(a, 5)
  await a.click('.again')
  await a.waitForFunction(() => !live && now && bar.index === 0)
  assert.equal(await a.evaluate(() => now.seed), privateCopy.now.seed)
  await a.close()
  console.log(
    'Live pause, suspended audio clock, station changes, saved playback, Next, Replay and rejoining',
  )

  // Jump back to just before a UTC hour rolls over. Let it cross naturally.
  const before = await b.evaluate(() => {
    window.shift += Date.parse('2027-01-01T00:00:00Z') - Date.now() - 4900
    return generation
  })
  await b.waitForFunction((id) => generation > id, before)
  const outgoing = await synced(b, 3)
  await b.waitForFunction(() => pending.some((cue) => cue.track))
  const next = await b.evaluate(() => pending.find((cue) => cue.track).track)
  assert.equal(next.utc, frame(midnight))
  assert(Math.abs(next.start - outgoing.now.start - outgoing.now.duration) < 0.001)
  await b.waitForFunction((seed) => now?.seed === seed, next.seed)
  const incoming = await synced(b, 3)
  assert.equal(incoming.generation, outgoing.generation)
  assert(incoming.elapsed < 1)
  await b.waitForFunction(() => {
    const a = new Float32Array(512)
    scope.getFloatTimeDomainData(a)
    return a.some((x) => Math.abs(x) > 0.03)
  })
  await b.tap('.live')
  await b.waitForFunction(() => !live && now && bar.index === 0)
  assert.equal(await b.evaluate(() => now.seed), next.seed)
  assert.deepEqual(errors, [])
  console.log('Clock correction, year boundary, audible handoff and leaving live on a phone')
}

test('Two listeners follow the same live broadcast across joins, stalls and a year boundary', async () => {
  schedule()
  const browser = await launch()
  try {
    await listenTogether(browser)
  } finally {
    await browser.close()
  }
})
