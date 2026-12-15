const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { makeSong, broadcastHour, broadcastAt, hourFrames, networks } = require('../../.cache/test/engine.cjs')
const references = require('./reference.json')
const predictions = require('./lines.json')

test('Harmony, length, variety and adjacent song contrast', () => {
  require('./validate.cjs').validate(20)
})

test('Lo-fi networks predict what the training script predicted', () => {
  const nets = networks()
  for (const part of ['rhythm', 'pitch']) {
    assert(predictions[part].length >= 6)
    for (const { rows, logits } of predictions[part]) {
      const out = nets[part](rows)
      assert.equal(out.length, logits.length)
      for (const [i, value] of logits.entries()) assert(Math.abs(out[i] - value) < 0.004, part + ' ' + i)
    }
  }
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
