import { SR } from '../shared/stations.js'
import { dice, songInfo, songGroups, overlapFrames } from '../shared/song.js'

// Both the sleeve preview and the worker can locate a show without composing
// the earlier songs. All timestamps here are integer frames since the Unix epoch.
export const hourFrames = 3600 * SR

function plannedFrames({ channel, seed, tempo }) {
  const draw = dice(seed ^ (channel < 3 ? 0xf97aedb1 : 0xb2ea84))
  if (channel >= 3) draw.random() // Second theme, before the length draw.
  const groups = songGroups(channel, tempo, draw.pick)
  // The first three stations stretch the eighth bar and ease into the ending.
  const rubato = channel < 3 ? (groups - 1) * (channel === 2 ? 0.021 : 0.008) + 0.096 : 0
  return Math.round(((groups * 8 + rubato) * SR * 240) / tempo) - overlapFrames(channel, tempo)
}

export function broadcastHour(channel, hour) {
  const { random } = dice(Math.imul(hour, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca6b))
  const tracks = []
  let length = 0,
    best,
    duration = 0
  // Slide a 15-song window until its duration is within 0.1% of an hour.
  // Bound the search on slow phones, retaining the closest complete show.
  for (let i = 0; i < 4096; i++) {
    const song = songInfo(channel, Math.floor(random() * 4294967296))
    const prev = tracks.at(-1)
    if (
      prev &&
      (prev.key === song.key || prev.groove === song.groove ||
        Math.abs(prev.tempo - song.tempo) < 4 || prev.title === song.title)
    ) continue
    song.frames = plannedFrames(song)
    tracks.push(song)
    length += song.frames
    if (tracks.length > 15) length -= tracks.shift().frames
    if (tracks.length < 15 || Math.abs(length - hourFrames) >= Math.abs(duration - hourFrames)) continue
    best = tracks.slice()
    duration = length
    if (Math.abs(duration - hourFrames) <= hourFrames / 1000) break
  }
  let elapsed = 0
  const base = hour * hourFrames
  let end = base
  return best.map((track) => {
    const start = end
    elapsed += track.frames
    // Scale only the small correction to keep the product in safe integer range.
    end = base + elapsed + Math.round((elapsed * (hourFrames - duration)) / duration)
    return { ...track, start, end }
  })
}

export function broadcastAt(channel, frame) {
  return broadcastHour(channel, Math.floor(frame / hourFrames)).find((track) => frame < track.end)
}
