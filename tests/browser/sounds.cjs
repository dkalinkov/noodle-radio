/* global active, ctx, generation, live, mixer, now, room */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { launch, playerUrl } = require('./fixture.cjs')

test('Sounds of Tokyo follows the audio device and keeps music and live timing intact', async (t) => {
  const b = await launch()
  t.after(() => b.close())
  const p = await b.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
  p.setDefaultTimeout(7500)
  await p.context().setOffline(true)
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  await p.addInitScript(() => {
    window.room = { routes: new WeakMap(), loops: [], workers: 0, ended: 0, reject: false }
    const Base = window.Worker
    window.Worker = class extends Base {
      constructor(...args) {
        if (room.reject) throw Error('Simulate a worker launch failure')
        super(...args)
        room.workers++
      }
      terminate() {
        room.workers--
        super.terminate()
      }
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      room.routes.set(this, args[0])
      return connect.apply(this, args)
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop) {
        room.loops.push(this)
        this.addEventListener('ended', () => room.ended++)
      }
      return start.apply(this, args)
    }
  })
  await p.goto(playerUrl + '?station=lofi&seed=23&power=low')
  await p.tap('#sounds-open')
  assert(await p.isDisabled('#sounds-reset'))
  assert(
    await p.evaluate(() => {
      const dialog = document.querySelector('#sounds')
      return dialog.scrollWidth === dialog.clientWidth && dialog.scrollHeight === dialog.clientHeight
    }),
  )
  await p.tap('#rain button')
  await p.press('#rain input', 'ArrowRight')
  assert.equal(await p.getAttribute('#rain input', 'aria-valuetext'), '46%')
  await p.tap('#rain button')
  await p.tap('#rain button')
  assert.equal(await p.inputValue('#rain input'), '46')
  for (const id of ['shop', 'train', 'vinyl']) await p.tap('#' + id + ' button')
  assert.equal(await p.evaluate(() => room.workers), 0)
  await p.tap('#sounds-play')
  await p.waitForFunction(() => now && room.loops.length === 4 && room.workers === 1)
  assert.equal(await p.textContent('#sounds-song'), 'Rain Notes')
  const original = await p.evaluate(() => {
    for (const source of room.loops) {
      const buffer = source.buffer
      const gain = room.routes.get(source)
      if (source.context !== ctx || room.routes.get(gain) !== mixer) throw Error('Bypassed master')
      const left = buffer.getChannelData(0),
        right = buffer.getChannelData(1)
      for (const side of [left, right]) {
        if (!side.every((x) => Math.abs(x) < 0.083) || !side.some((x) => Math.abs(x) > 0.015))
          throw Error('Silent or unbounded layer')
      }
      if (!left.some((x, i) => x !== right[i])) throw Error('Missing stereo spread')
    }
    return generation
  })
  await p.tap('#sounds-play')
  await p.waitForFunction(() => ctx.state === 'suspended')
  await p.tap('#sounds-play')
  await p.waitForFunction(() => ctx.state === 'running')
  assert.equal(await p.evaluate(() => generation), original)
  await p.keyboard.press('Escape')
  await p.tap('#mute')
  await p.waitForFunction(() => mixer.gain.value < 0.001)
  await p.tap('#mute')
  await p.tap('.live')
  await p.waitForFunction(() => live && now)
  const joined = await p.evaluate(() => generation)
  await p.tap('#sounds-open')
  assert.equal(await p.textContent('#sounds-status'), 'Live')
  await p.tap('#sounds-reset')
  await p.waitForFunction(() => room.ended === 4)
  assert.equal(await p.evaluate(() => room.loops.length), 4)
  assert(await p.isDisabled('#sounds-reset'))
  // A failed worker and a cancelled render should both leave the station running.
  await p.evaluate(() => {
    room.reject = true
  })
  await p.tap('#vinyl button')
  assert.equal(await p.inputValue('#vinyl input'), '0')
  assert.match(await p.textContent('#sounds-help'), /retry/)
  await p.evaluate(() => {
    room.reject = false
    document.querySelector('#shop button').click()
    document.querySelector('#sounds-reset').click()
  })
  assert.equal(await p.evaluate(() => room.workers), 1)
  await p.tap('#vinyl button')
  await p.waitForFunction(() => room.loops.length === 5 && room.workers === 1)
  assert.equal(await p.evaluate(() => active && live && generation), joined)
  assert.deepEqual(errors, [])
})
