import type { Bar, Phrase, Song } from '../score.js'
import type { StationId } from '../../shared/music.js'
import weights from '../../../assets/models/models.json'
import { dice } from '../../shared/song.js'
import { sketch } from './composer.js'

// One 40-unit network per station (except Lo-fi, which uses lines.json). The
// first head predicts the next onset. After we choose a gap, the second
// predicts the interval to sing over it. Only the active network is unpacked,
// once, in the generation worker.
interface Network {
  channel: StationId
  predict(history: Uint8Array, step: number): Float32Array
  intervals(gap: number): Float32Array
}
let loadedModel: Network | undefined
function network(channel: StationId): Network {
  if (loadedModel?.channel === channel) return loadedModel
  const [E, T, G, P] = weights.models[channel].map(([scale, bytes]) => {
    if (typeof scale !== 'number' || typeof bytes !== 'string') throw Error('Invalid network weights')
    return Float32Array.from(atob(bytes), (x) => ((x.charCodeAt(0) << 24) >> 24) * scale)
  })
  const n = weights.width,
    h = new Float32Array(n)
  const timing = new Float32Array(12),
    pitch = new Float32Array(19)
  function predict(history: Uint8Array, step: number) {
    h.set(E.subarray((132 + step) * n, (133 + step) * n))
    for (let k = 0; k < 4; k++) {
      const row = k * 33
      const a = (row + history[2 * k]) * n
      const b = (row + 20 + history[2 * k + 1]) * n
      for (let i = 0; i < n; i++) h[i] += E[a + i] + E[b + i]
    }
    timing.fill(0)
    for (let i = 0; i < n; i++) {
      const v = (h[i] = Math.tanh(h[i]))
      for (let j = 0; j < 12; j++) timing[j] += v * T[i * 12 + j]
    }
    return timing
  }
  function intervals(gap: number) {
    pitch.fill(0)
    const offset = (Math.min(12, gap) - 1) * n
    for (let i = 0; i < n; i++) {
      const v = Math.tanh(h[i] + G[offset + i])
      for (let j = 0; j < 19; j++) pitch[j] += v * P[i * 19 + j]
    }
    return pitch
  }
  return (loadedModel = { channel, predict, intervals })
}

// Gumbel-max sampling from logits. Keep the RNG completely separate from
// instrument selection, timing and dynamics so playback can be reproduced.
function auditionPhrase(
  guide: Bar[],
  channel: StationId,
  net: Network,
  random: () => number,
  locked: (Phrase | null)[] | null,
) {
  const funk = channel === 1 || channel === 5
  const jazz = channel === 2
  const low = channel === 5 ? 56 : channel === 4 ? 59 : 60
  const high = channel === 5 ? 77 : channel === 1 ? 80 : 81
  const history = new Uint8Array(8)
  const noise = () => -Math.log(-Math.log(0.00001 + 0.99998 * random()))
  let previous: number | undefined, time: number, anchor: number | undefined
  return guide.map((bar, i) => {
    const line: Phrase = []
    for (const [k, [step, note, length]] of bar.phrase.entries()) {
      const at = i * 16 + step
      const known = locked?.[i]?.[k]
      let t = known ? known[0] + 16 * i : at
      let p = known?.[1] ?? note
      const end = ((known ? locked![i]! : bar.phrase)[k + 1]?.[0] ?? 16) + 16 * i
      if (previous !== undefined && t - time <= 16) {
        const onsets = net.predict(history, time % 16)
        // Keep the main rhythmic landmarks. Move inner attacks within the
        // pocket, leaving space for the next accent and any held note.
        if (!known && k && step % 4 && !locked?.[i]) {
          let best = -Infinity
          const radius = jazz ? 2 : 1
          const left = Math.max(time + 1, at - radius)
          const right = Math.min(at + radius, end - 1, time + 16)
          for (let s = left; s <= right; s++) {
            const d = Math.min(12, s - time)
            const fit = onsets[d - 1] + noise() * 0.78 - Math.abs(s - at) * 0.88 - (jazz && s % 2 ? 2.5 : 0)
            if (fit > best) {
              best = fit
              t = s
            }
          }
        }
        if (!known) {
          const logits = net.intervals(t - time)
          let best = -Infinity
          const final = k === bar.phrase.length - 1 && i === 3
          const sliding = k && length <= 2 && t % 4 && bar.phrase[k + 1]
          for (let q = Math.max(low, previous - 9); q <= Math.min(high, previous + 9); q++) {
            const jump = q - previous
            const color = (q - bar.home + 12) % 12
            const stable = color === 0 || color === bar.third || color === bar.fifth
            const tone = bar.tones.includes(q % 12)
            // Chromatic approach tones are allowed only as short pickups.
            if (!tone && !(sliding && Math.abs(q - sliding[1]) === 1)) continue
            const focus = final ? 1.05 : k === 0 || length >= 4 ? 0.58 : 0.16
            const value =
              logits[jump + 9] * 0.79 +
              noise() * 0.76 +
              (stable ? focus : tone && color !== 1 ? 0 : -1.55) -
              Math.abs(q - note) * (bar.solo ? 0.17 : 0.32) -
              Math.max(0, Math.abs(jump) - 5) * 0.49 -
              (jump === 0 ? (history[0] === 10 ? 3 : funk ? 0.21 : 0.92) : 0) -
              (i === 2 && k === 0 ? Math.abs(q - anchor!) * 0.18 : 0)
            if (value > best) {
              p = q
              best = value
            }
          }
        }
        const leap = p - previous
        if (Math.abs(leap) > 9 || t - time > 16) history.fill(0)
        else {
          history.copyWithin(2, 0, 6)
          history[0] = leap + 10
          history[1] = Math.min(t - time, 12)
        }
      } else history.fill(0)
      if (line.length) {
        const last = line.at(-1)!
        last[2] = Math.min(last[2], (t % 16) - last[0])
      }
      line.push([t % 16, p, Math.min(known?.[2] ?? length, end - t)])
      previous = p
      time = t
      anchor ??= p
    }
    return line
  })
}

// Judge the complete four bars, including the seam with the previous phrase.
// Prefer a singable contour, an answer to the opening figure and a landing
// note. A short approach must actually resolve after all pitches are known.
function review(take: Phrase[], guide: Bar[], prior: number | undefined, channel: StationId) {
  const funk = channel === 1 || channel === 5
  let cost = 0,
    last = prior,
    leap = 0,
    runs = 0,
    high = -1,
    low = 128,
    peak = 0
  let count = 0,
    change = 0
  for (const [i, line] of take.entries()) {
    const bar = guide[i]
    for (const [j, [t, n, len]] of line.entries()) {
      const delta = last == null ? 0 : n - last
      const span = Math.abs(delta)
      count++
      if (n !== bar.phrase[j][1]) change++
      if (n > high) {
        high = n
        peak = i
      }
      low = Math.min(low, n)
      if (!bar.tones.includes(n % 12)) {
        const next = line[j + 1]
        if (!next || Math.abs(next[1] - n) !== 1 || !bar.tones.includes(next[1] % 12)) return Infinity
      }
      if (span > 5) cost += (span - 5) * (j === 0 ? 0.37 : 1.04)
      if (Math.abs(leap) > 4 && Math.sign(delta) === Math.sign(leap)) cost += 1.35
      if (span === 0 && count > 1) cost += funk ? 0.14 : 0.74
      runs = delta === leap ? runs + 1 : 0
      if (runs >= 2) cost += 1.65
      if (i === 2 && take[0][j] && j < 2) {
        const echo = take[0][j]
        cost += Math.min(5, Math.abs(n - echo[1])) * 0.22 + Math.abs(t - echo[0]) * 0.13
      }
      if (i === 3 && j === line.length - 1) {
        const degree = (n - bar.home + 12) % 12
        if (![0, bar.third, bar.fifth].includes(degree)) cost += 1.05
        if (len >= 3 && span > 4) cost += 0.7
      }
      leap = delta
      last = n
    }
  }
  if (count >= 6) {
    cost += Math.max(0, 5 - (high - low)) * 0.86 + Math.max(0, high - low - 12) * 0.48
    if (peak === 1 || peak === 2) cost -= 0.6
    if (change < count * 0.22) cost += 1.12
  }
  return cost
}

function direct(song: Song) {
  const {
    bars,
    meta: { seed, channel },
  } = song
  if (channel === 3) {
    // Lo-fi phrases arrive already written by the chord-aware networks.
    const arc = [0.96, 1.035, 1.1, 0.9]
    for (const [i, b] of bars.entries()) b.expression = arc[i % 4]
    return song
  }
  const random = dice(seed ^ 0xad082bda).random
  const net = network(channel),
    memory = new Map<string, Phrase[]>()
  let prior: number | undefined
  for (let base = 0; base < bars.length; base += 4) {
    const guide = bars.slice(base, base + 4)
    const first = guide[0]
    const key = guide.map((b) => b.symbol).join(' ')
    const hook = ['hook', 'chorus', 'drop'].includes(first.name)
    const saved = memory.get(key)
    // Quote the opening two bars literally on a return. Let the soloist
    // change the ending and let the last chorus bring back the full theme.
    const reuse = saved && !first.solo && first.name !== 'bridge'
    const recall = reuse && hook && first.index === 0
    const locked = reuse
      ? saved
          .slice(0, recall ? 4 : 2)
          .map((line, i) =>
            line.length === guide[i].phrase.length &&
            line.every(([t], j) => Math.abs(t - guide[i].phrase[j][0]) <= 1)
              ? line
              : null,
          )
      : null
    let best = Infinity,
      choice = guide.map((b) => b.phrase)
    const count = locked?.length === 4 && locked.every(Boolean) ? 1 : 6
    for (let k = 0; k < count; k++) {
      const take = auditionPhrase(guide, channel, net, random, locked)
      const score = review(take, guide, prior, channel)
      if (score < best) {
        best = score
        choice = take
      }
    }
    if (!saved && ['verse', 'chorus', 'hook', 'drop'].includes(first.name)) memory.set(key, choice)
    // Shape one dynamic arc across the four bars. Quiet endings make room
    // for the answering instrument. Keep the dance accents short and even.
    for (const [i, line] of choice.entries()) {
      const b = guide[i]
      b.phrase = line
      b.expression = (channel === 1 || channel === 5 ? [0.99, 0.96, 1.05, 0.98] : [0.96, 1.035, 1.1, 0.9])[i]
      if (line.length) prior = line.at(-1)![1]
    }
  }
  return song
}
export function makeSong(channel: StationId, seed: number) {
  return direct(sketch(channel, seed))
}
