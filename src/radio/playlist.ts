import type { BandMix, EditPoint } from '../shared/band.js'
import type { Instruments, Song, Stereo } from '../engine/score.js'
import type { BroadcastSlot, StationId } from '../shared/music.js'
import type { AudioBlock, Tune } from '../shared/messages.js'
import { SR } from '../shared/stations.js'
import { overlapFrames } from '../shared/song.js'
import { broadcastAt } from './broadcast.js'
import { perform } from '../engine/performance/perform.js'
import { successor } from '../engine/composition/composer.js'
import { makeSong } from '../engine/composition/director.js'

// Keep the pitch and all the score's rubato. Spread the difference between
// the planned slot and the exact score over the bars before synthesis.
export function broadcastSong(slot: BroadcastSlot) {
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
export function station(
  channel: StationId,
  seed: number,
  samples: Instruments,
  quality = { light: false },
  liveFrame?: number,
  mix?: BandMix,
  after?: EditPoint,
  tape?: Tune['tape'],
) {
  let song: Song | null = null,
    render: (settings?: BandMix) => Stereo,
    index: number,
    offset: number,
    tail: Stereo | null = null,
    tailOffset = 0,
    tapeIndex = tape?.index ?? 0
  const live = liveFrame !== undefined
  // Rebuild the anchor bar with its original instruments so sustained notes
  // and the outgoing record's tail can ring across the edit.
  if (after) {
    next(after.mix)
    after = undefined
  } else if (liveFrame !== undefined) {
    // Joining during a crossfade also needs the previous band's last chord.
    const slot = broadcastAt(channel, liveFrame)
    const elapsed = liveFrame - slot.start
    // The longest fade outlasts an entire Techno Funk bar. Use the actual
    // outgoing tempo so a second-bar join never rewinds to the opening bar.
    if (elapsed < 2.2 * SR && elapsed < overlapFrames(channel, broadcastAt(channel, slot.start - 1).tempo)) {
      liveFrame = slot.start - 1
      next()
    }
  }
  return () => next(mix)

  function next(settings = mix): AudioBlock {
    const first = !song
    if (!song) {
      const slot = liveFrame !== undefined && broadcastAt(channel, liveFrame)
      song = slot ? broadcastSong(slot) : makeSong(channel, seed)
      if (tape) song.meta.tapeIndex = tapeIndex
      index = offset = 0
      if (after) {
        while (index < after.index) offset += song.bars[index++].frames
      } else if (slot && liveFrame !== undefined) {
        while (slot.start + offset + song.bars[index].frames <= liveFrame) {
          offset += song.bars[index++].frames
        }
      }
      if (slot) liveFrame = slot.end
      render = perform(song, samples, quality, after ? index : Math.max(0, index - 1))
      if (index && !after) render(settings) // Warm up the room and let sustained notes cross the join.
    }
    const track = first ? song.meta : null
    // Keep the original beat length when a final bar overlaps the next intro.
    const { frames, name } = song.bars[index]
    const bar = { index, frames, name, offset }
    let pair = render(settings)
    if (tail) {
      const n = tail[0].length
      // A slow outro can overlap more than one bar of a fast tape track.
      for (let i = 0; i < pair[0].length && tailOffset < n; i++, tailOffset++) {
        const t = tailOffset / (n - 1),
          angle = (channel === 5 ? Math.sqrt(Math.sqrt(t)) : t) * Math.PI * 0.5
        const a = Math.cos(angle),
          b = Math.sin(angle)
        for (let side = 0; side < 2; side++) pair[side][i] = tail[side][tailOffset] * a + pair[side][i] * b
      }
      if (tailOffset === n) tail = null
    }
    offset += frames
    if (++index === song.bars.length) {
      tail = [pair[0].slice(-song.fade), pair[1].slice(-song.fade)]
      tailOffset = 0
      pair = [pair[0].slice(0, -song.fade), pair[1].slice(0, -song.fade)]
      if (tape) {
        tapeIndex = (tapeIndex + 1) % tape.tracks.length
        ;({ channel, seed } = tape.tracks[tapeIndex])
      } else if (!live) seed = successor(song.meta)
      song = null
    }
    return { left: pair[0], right: pair[1], track, bar }
  }
}
