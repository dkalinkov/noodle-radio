const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')
const { SR, broadcastAt, broadcastHour, broadcastSong, hourFrames, successor } = require('./load.cjs').load()
const url = pathToFileURL(process.cwd() + '/Noodle-Radio.html').href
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

schedule()
