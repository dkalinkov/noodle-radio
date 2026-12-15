import type { Song, Voice, Play } from '../score.js'
import trio from '../../../assets/models/trio.json'
import { dice } from '../../shared/song.js'

// Take one joint bass/piano draw per beat. On the newer stations, interpolate
// relative to the drummer's actual strokes. Keep club quarter notes on time.
export function bandClock(song: Song) {
  const { meta } = song
  const { random, pick } = dice(meta.seed ^ 0xadc08)
  const intensity = [0.44, 0.4, 0.85, 0.77, 0.57, 0.22][meta.channel]
  const pulse = 60 / meta.tempo
  const tight = meta.channel === 5 || meta.channel === 1
  const density = trio.sync.map((xs) => {
    const sum = xs.reduce((a, b) => a + b)
    let mass = 0
    return xs.map((x) => (mass += x / sum))
  })
  let bass = 0,
    keys = 0,
    energy = 1
  return (i: number, events: number[][] = []) => {
    const bar = song.bars[i]
    const { index, name } = bar
    const response = index % 4 === 3
    const lofi = meta.channel === 3 && 'loud' in bar
    const loud = lofi
      ? bar.loud === 2 || !!bar.hook
      : bar.refrain || bar.solo || name === 'hook' || name === 'drop'
    const quiet = lofi ? bar.loud === 0 : name === 'break' || bar.down
    const from = energy
    energy =
      (loud ? 1.063 : quiet ? 0.89 : 1) +
      [0, -0.045, 0.038, 0.002, 0.023, -0.026, 0.061, -0.026][index % 8] +
      random() * 0.043 -
      0.021
    const follow = Array<number>(17).fill(0)
    const priority = Array<number>(17).fill(0)
    if (!tight)
      for (const [stamp, number, velocity] of events) {
        const n = Math.round(stamp / 1000)
        const score = velocity * (number === 36 ? 2 : 1)
        if (n >= 0 && n <= 16 && score > priority[n]) {
          priority[n] = score
          follow[n] = Math.max(-0.032, Math.min(0.032, (stamp * 0.001 - n) * pulse * 0.25))
        }
      }
    const offsets: number[][] = []
    for (let q = 0; q < 4; q++) {
      const v = random()
      const choice = density[q].findIndex((x) => x >= v)
      bass = bass * 0.28 + (Math.floor(choice / 9) - 4) * 0.0072
      keys = keys * 0.34 + ((choice % 9) - 4) * 0.0066
      offsets.push([bass * intensity, keys * intensity])
    }
    const shift = (tick: number, part: 0 | 1) => {
      const q = Math.min(3, Math.max(0, Math.floor(tick / 4)))
      const nearest = Math.round(tick)
      const anchor = priority[nearest] ? follow[nearest] : follow[q * 4] * 0.52
      return anchor * (part === 0 ? 0.85 : 0.57) + offsets[q][part]
    }
    const gain = (s: number) => from + ((energy - from) * s) / 16
    const hand = (s: number) => {
      const roll = !tight && s === 0 && random() < (bar.down || response ? 0.63 : 0.26) ? pick([-1, 1, 1]) : 0
      const samples = trio.touch.map((row) => pick(row))
      const values = samples.map(([timing, power, duration], n) => ({
        offset: timing * 0.001 * intensity + roll * (n - 1.5) * 0.011,
        dynamic: Math.min(1.18, Math.max(0.82, power * 0.01)) * gain(s),
        hold: 0.86 + 0.15 * Math.min(1.6, duration / 180),
      }))
      return values
    }
    const accents = bar.phrase.map(([s, n, len], k, line) => {
      const prev = line[k - 1],
        next = line[k + 1]
      const dir = prev ? Math.sign(n - prev[1]) : 0
      const dt = (Math.min(next ? next[0] - s : 16 - s, len) * pulse) / 4
      const [gate, velocity] = pick(trio.art[dt > 0.33 ? 2 : dt > 0.17 ? 1 : 0][dir + 1])
      const connected = next && s + len >= next[0]
      const long = !tight && len >= 3
      const strength = (k === 0 ? 1.07 : !next && len < 3 ? 0.84 : long ? 1.08 : 0.96) * gain(s)
      const arc = Math.max(0.82, Math.min(1.18, 0.37 + 0.63 * velocity * 0.01))
      return {
        dynamic: strength * arc * (bar.expression ?? 1),
        gate: connected
          ? Math.min(0.998, 0.67 + gate * 0.0035)
          : Math.min(1, (long ? 0.82 : 0.61) + gate * 0.0037),
        legato: connected && Math.abs(n - next[1]) < 6,
        start: shift(s, 1) + intensity * (connected ? -0.004 : 0.006),
        scoop: !prev && long && random() < 0.43,
        grace:
          !tight &&
          long &&
          ((prev && s - prev[0] - prev[2] >= 1) || (!prev && s > 0)) &&
          random() < (loud ? 0.29 : 0.16),
      }
    })
    return { shift, gain, hand, accents }
  }
}

// Sparse answer from another instrument. Resolve towards the following harmony
// in the rest after the lead. Omit the answer when the lead fills that space.
export function answer<Bus>(
  song: Song,
  idx: number,
  front: Voice,
  music: Bus,
  when: (s: number) => number,
  step: number,
  play: Play<Bus>,
) {
  const b = song.bars[idx],
    next = song.bars[idx + 1]
  if (!next || b.final || b.name === 'outro' || b.name === 'build' || b.index % 2 === 0) return
  const { channel, seed } = song.meta
  const line = b.phrase
  const last = line.at(-1)
  const rest = last ? Math.ceil(last[0] + last[2]) : 5
  const { random, pick } = dice(seed ^ Math.imul(idx + 1, 0x719f))
  if (rest > 12 || random() > (b.index % 4 === 3 ? 0.79 : 0.51)) return
  const club = channel === 5 || channel === 1
  const mallet = !club && front !== 'vibes' && channel !== 0
  const voice = mallet ? 'vibes' : front === 'guitar' ? 'piano' : 'guitar'
  const start = Math.max(rest + 1, pick([9, 10, 11, 12]))
  const target = next.phrase[0]?.[1] ?? next.chord.at(-1)! + 8
  const tones = []
  for (let n = club ? 57 : 62; n <= (club ? 73 : 79); n++) if (b.tones.includes(n % 12)) tones.push(n)
  const cost = (n: number) => Math.abs(n - target) + (last && n === last[1] ? 4 : 0)
  tones.sort((a, b) => cost(a) - cost(b))
  const end = tones[0]
  const lead = pick(tones.filter((x) => Math.abs(x - end) <= 7 && x !== end))
  const pair = start <= 12 && lead !== undefined
  const amp = mallet ? 0.168 : 0.21
  if (pair) play(music, voice, when(start), lead, step * (club ? 0.79 : 1.55), amp * 0.79, 0.39, 0, 0.112)
  play(
    music,
    voice,
    when(pair ? start + 2 : start),
    end,
    step * (club ? 1.2 : 1.88),
    amp,
    0.34,
    0,
    mallet ? 0.51 : 0.16,
  )
}
