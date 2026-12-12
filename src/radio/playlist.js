import { SR } from '../shared/stations.js'
import { overlapFrames } from '../shared/song.js'
import { broadcastAt } from './broadcast.js'
import { perform } from '../engine/performance/perform.js'
import { successor } from '../engine/composition/composer.js'
import { makeSong } from '../engine/composition/director.js'

// Keep the pitch and all the score's rubato. Spread the difference between
// the planned slot and the exact score over the bars before synthesis.
export function broadcastSong(slot) {
  const song = makeSong(slot.channel, slot.seed)
  const length = slot.end - slot.start
  const frames = Math.round(song.meta.duration * SR) + song.fade
  song.stretch = (length + song.fade) / frames
  let original = 0,
    adjusted = 0
  for (const bar of song.bars) {
    original += bar.frames
    const end = Math.round(original * song.stretch)
    bar.frames = end - adjusted
    adjusted = end
  }
  song.meta.utc = slot.start
  song.meta.duration = length / SR
  return song
}

// Save just the final chord and room tail. The next block begins on the new
// song's clock, so the timestamp, song ID and sound stay in sync during overlap.
export function station(channel, seed, samples, quality = { light: false }, liveFrame) {
  let song, render, index, offset, tail
  const live = liveFrame !== undefined
  // Joining during a crossfade also needs the previous band's last chord.
  if (live) {
    const slot = broadcastAt(channel, liveFrame)
    const elapsed = liveFrame - slot.start
    // The longest fade outlasts an entire Techno Funk bar. Use the actual
    // outgoing tempo so a second-bar join never rewinds to the opening bar.
    if (elapsed < 2.2 * SR && elapsed < overlapFrames(channel, broadcastAt(channel, slot.start - 1).tempo)) {
      liveFrame = slot.start - 1
      next()
    }
  }
  return next

  function next() {
    const first = !song
    if (first) {
      const slot = live && broadcastAt(channel, liveFrame)
      song = slot ? broadcastSong(slot) : makeSong(channel, seed)
      index = offset = 0
      if (slot) {
        while (slot.start + offset + song.bars[index].frames <= liveFrame) {
          offset += song.bars[index++].frames
        }
        liveFrame = slot.end
      }
      render = perform(song, samples, quality, Math.max(0, index - 1))
      if (index) render() // Warm up the room and let sustained notes cross the join.
    }
    const track = first ? song.meta : null
    // Keep the original beat length when a final bar overlaps the next intro.
    const { frames, name } = song.bars[index]
    const bar = { index, frames, name, offset }
    let pair = render()
    if (tail) {
      const n = tail[0].length
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1),
          angle = (channel === 5 ? Math.sqrt(Math.sqrt(t)) : t) * Math.PI * 0.5
        const a = Math.cos(angle),
          b = Math.sin(angle)
        for (let side = 0; side < 2; side++) pair[side][i] = tail[side][i] * a + pair[side][i] * b
      }
      tail = null
    }
    offset += frames
    if (++index === song.bars.length) {
      tail = pair.map((x) => x.slice(-song.fade))
      pair = pair.map((x) => x.slice(0, -song.fade))
      if (!live) seed = successor(song.meta)
      song = null
    }
    return { left: pair[0], right: pair[1], track, bar }
  }
}
