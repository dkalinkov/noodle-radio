const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { makeSong, broadcastHour, broadcastAt, hourFrames } = require('../../.cache/test/engine.cjs')
const references = require('./reference.json')

test('Harmony, length, variety and adjacent song contrast', () => {
  require('./validate.cjs').validate(20)
})

for (const { ch, seed, score } of references) {
  test('Station ' + ch + ' preserves its seeded score and UTC boundaries', () => {
    const song = makeSong(ch, seed)
    const digest = createHash('sha256').update(JSON.stringify(song)).digest('hex')
    assert.equal(digest, score, song.meta.title)
    const hour = 500001
    const slots = broadcastHour(ch, hour)
    assert.equal(slots.length, 15)
    assert.equal(slots[0].start, hour * hourFrames)
    assert.equal(slots.at(-1).end, (hour + 1) * hourFrames)
    for (const slot of slots) {
      assert.deepEqual(broadcastAt(ch, slot.start), slot)
      assert.deepEqual(broadcastAt(ch, slot.end - 1), slot)
      assert.equal(broadcastAt(ch, slot.end).start, slot.end)
    }
  })
}
