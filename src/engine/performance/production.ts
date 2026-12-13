import type { BandMix } from '../../shared/band.js'
import type { Voice, ProducedBar, ProducedScore, Quality, Play, Stereo } from '../score.js'
import { attackOffset, SR } from '../../shared/stations.js'
import { dice } from '../../shared/song.js'
import { answer, bandClock } from './ensemble.js'
import { room } from '../mixing/room.js'
import { carry } from '../mixing/carry.js'

// The same sampled instruments can be heard dry, on a worn tape, or through
// the club mix. Oscillators add the frequency ranges the acoustic kit lacks.
const cycle = 32768,
  mask = cycle - 1
const sine = Float32Array.from({ length: cycle }, (_, i) => Math.sin((i * 2 * Math.PI) / cycle))
const wave = (x: number) => sine[(x | 0) & mask]
function strike(pair: Stereo, at: number, length: number, draw: (t: number, i: number) => void) {
  const start = Math.max(0, Math.round((at + attackOffset) * SR)),
    n = Math.min(pair[0].length - start, Math.ceil(length * SR))
  for (let i = 0; i < n; i++) draw(i / SR, start + i)
}
function bassDrum(pair: Stereo, at: number, level: number, club: boolean) {
  let phase = 0
  const fall = club ? 56 : 36
  strike(pair, at, club ? 0.43 : 0.34, (t, i) => {
    phase += (cycle / SR) * ((club ? 49 : 55) + 105 * Math.exp(-fall * t) + 890 * Math.exp(-1100 * t))
    const body = Math.tanh(1.82 * wave(phase)) * Math.min(1, t * 2600) * Math.exp(-(club ? 8.7 : 11) * t)
    const x = level * body * Math.min(1, ((club ? 0.43 : 0.34) - t) * 55)
    pair[0][i] += x
    pair[1][i] += x
  })
}
function clap([L, R]: Stereo, at: number, level: number, rand: () => number, gate: boolean) {
  let lp = 0,
    lo = 0,
    air = 0
  strike([L, R], at, gate ? 0.48 : 0.23, (t, i) => {
    const n = rand() * 2 - 1
    lp += 0.52 * (n - lp)
    lo += 0.18 * (lp - lo)
    air += 0.11 * (n - air)
    const burst = t < 0.033 ? Math.exp(-240 * (t % 0.011)) : Math.exp(-(t - 0.033) * (gate ? 8 : 26))
    const env = burst * level * Math.min(1, t * 1700, ((gate ? 0.48 : 0.23) - t) * 80)
    L[i] += env * (lp - lo)
    R[i] += env * (lp - 0.8 * lo - 0.2 * air)
  })
}
function tone(pair: Stereo, at: number, note: number, length: number, level: number, voice: string, pan = 0) {
  const pad = voice === 'pad',
    low = voice === 'sub'
  const step = (cycle / SR) * 440 * 2 ** ((note - 69) / 12)
  const attack = pad ? 0.32 : low ? 0.012 : 0.002,
    release = pad ? 1.35 : low ? 0.1 : 0.08
  const decay = pad ? 0.13 : low ? 0.75 : 4
  const a = level * Math.sqrt(1 - pan),
    b = level * Math.sqrt(1 + pan)
  let x = 0,
    y = cycle * 0.213,
    z = cycle * 0.413
  const damp = Math.exp(-decay / SR),
    harmonics = Math.exp(-12 / SR)
  let volume = 1,
    brightness = 1
  strike(pair, at, length + release, (t, i) => {
    const env =
      Math.min(1, t / attack) * volume * Math.max(0, Math.min(1, (length + release - t) / release)) ** 2
    volume *= damp
    x += step
    if (pad) {
      y += step * 1.0048
      z += step * 0.9958
      const c = wave(x) + 0.24 * wave(x * 2) + 0.18 * wave(x * 3)
      pair[0][i] += a * env * (c + 0.65 * wave(y) + 0.24 * wave(y * 2) + 0.16 * wave(y * 4))
      pair[1][i] += b * env * (c + 0.65 * wave(z) + 0.24 * wave(z * 2) + 0.16 * wave(z * 4))
    } else {
      const v = low
        ? wave(x) + 0.16 * wave(2 * x)
        : wave(x) +
          (brightness *= harmonics) *
            (0.52 * wave(2 * x) + 0.38 * wave(3 * x) + 0.31 * wave(5 * x) + 0.24 * wave(7 * x)) +
          0.21 * wave(x * 2)
      pair[0][i] += a * env * v
      pair[1][i] += b * env * v
    }
  })
}
const kits: Partial<Record<number, Voice>> = {
  36: 'kick',
  38: 'snare',
  40: 'snare',
  37: 'stick',
  42: 'hat',
  22: 'hat',
  44: 'foot',
  26: 'open',
  46: 'open',
  51: 'ride',
  53: 'ride',
  59: 'ride',
  49: 'crash',
  55: 'crash',
  57: 'crash',
  52: 'crash',
  41: 'floor',
  43: 'floor',
  45: 'tom',
  47: 'tom',
  48: 'tom',
  50: 'tom',
}
const loops = [
  [
    [0, 5],
    [7, 2],
    [10, 4],
  ],
  [
    [0, 8],
    [10, 2],
    [13, 2],
  ],
  [
    [0, 4],
    [6, 5],
    [14, 1],
  ],
  [
    [0, 6],
    [9, 4],
    [15, 1],
  ],
]
const funkLines = [
  [
    [0, 1.3, 0],
    [2, 1, 12],
    [5, 1.5, 0],
    [7, 1, 7],
    [10, 1.4, 12],
    [13, 1, 7],
    [14, 1.5, 0],
  ],
  [
    [0, 2, 0],
    [3, 1, 12],
    [6, 1.3, 0],
    [9, 1, 7],
    [11, 1, 12],
    [14, 1.6, 0],
  ],
  [
    [0, 1.6, 0],
    [3, 2, 0],
    [6, 1, 12],
    [7, 1, 7],
    [10, 1, 0],
    [12, 1, 7],
    [14, 1.5, 12],
  ],
  [
    [0, 1, 0],
    [2, 1.6, 0],
    [5, 1, 12],
    [7, 1.6, 0],
    [10, 1.2, 7],
    [13, 1, 12],
    [15, 1, 7],
  ],
]
export function produce(
  song: ProducedScore,
  quality: Quality,
  play: Play<Stereo>,
  first: number,
  beginBar: (index: number, mix: BandMix, kit: Stereo, time: (s: number) => number) => void,
  part: (next: keyof BandMix) => void,
) {
  const { meta, side, bars, drums, main, swing, offset } = song
  const { tempo, groove } = meta
  const lofi = side === 0,
    vapor = side === 1,
    club = side === 2
  const { random, advance } = dice(meta.seed ^ 0xfad103)
  const step = (15 / tempo) * (song.stretch || 1)
  const r = (a: number, b: number) => a + (b - a) * random()
  const cursor = bars.slice(0, first).reduce((sum, b) => sum + b.frames, 0)
  const mix = consoleMix(song, quality, cursor)
  const clock = bandClock(song)
  let bar = 0
  const buses: Stereo[] = Array.from({ length: 3 }, () => [
    new Float32Array(9 * SR),
    new Float32Array(9 * SR),
  ])
  function arrange(t: number, mix: BandMix = {}) {
    const b = bars[bar],
      { index, name, root, chord, final } = b
    const [kit, bottom, music] = buses
    const audible = bar >= first
    const originalKit = audible && !mix.drums
    const snareClap = (at: number, level: number, gate: boolean) => {
      if (originalKit) clap(kit, at, level, random, gate)
      else advance(Math.ceil((gate ? 0.48 : 0.23) * SR))
    }
    const performance = drums[(bar + offset) % drums.length]
    const feel = clock(bar, performance)
    const voice = b.lead
    const early = name === 'intro' && index < 2
    const stripped = name === 'break' || (name === 'outro' && index >= 4)
    const build = name === 'build',
      peak = name === 'hook' || name === 'drop'
    const down = index === 0 && peak
    const end = index === 7,
      cut = end && (bars[bar + 1]?.name === 'drop' || bars[bar + 1]?.name === 'break')
    const dropOut = (stripped && (index < 4 || (name === 'outro' && !club && index >= 6))) || final
    const tOf = (s: number) =>
      t + step * (s + (s % 2 === 1 ? (lofi ? 0.11 + 0.12 * swing : club ? 0.032 + 0.055 * swing : 0.038) : 0))
    beginBar(bar, mix, kit, tOf)
    const drift = lofi ? 0.018 + 0.012 * swing : vapor ? 0.012 : 0.003
    const hit = (name: Voice, at: number, v: number, pan = 0, detune = 0, len = 1.6, layer = 0) =>
      play(kit, name, at, 0, len, v, pan, layer, 0.06, 0, detune)
    if (club && final) {
      // Two beats of the outgoing kit, then hand the downbeat to the new song.
      if (originalKit) bassDrum(kit, t, 0.326, true)
      hit('open', tOf(2), 0.061, 0.25, 1.3, 0.092)
      if (originalKit) bassDrum(kit, tOf(4), 0.28, true)
      snareClap(tOf(4), 0.39, false)
      hit('ride', tOf(6), 0.061, 0.21, -0.5, 1.1)
    }
    if (club && !dropOut) {
      for (let q = 0; q < 16; q += 4) {
        if (cut && q >= 12) continue
        if (!build || index < 6 || q === 0) {
          if (originalKit) bassDrum(kit, tOf(q), 0.406, true)
          hit('kick', tOf(q), 0.36, 0, 1, 0.15, 1)
        }
        if (!early || q % 8 === 4) hit('open', tOf(q + 2), peak ? 0.091 : 0.067, 0.29, 1.3, 0.092)
        if (q % 8 === 4) snareClap(tOf(q) + 0.004, 0.51, false)
      }
      if (build && index >= 6) {
        for (let s = 0; s < (cut ? 13 : 16); s += end ? 1 : 2)
          hit('snare', tOf(s), 0.08 + (s / 16) * 0.12, 0.02, s / 6, 0.115)
      }
    }
    for (const [stamp, number, velocity] of performance) {
      const key = kits[number],
        s = stamp / 1000,
        grid = Math.round(s)
      if (!key || dropOut || (cut && s >= 11.5)) continue
      const at = t + Math.max(-0.052, step * (club ? s * 0.62 + grid * 0.38 : s))
      const force = Math.min(1, velocity / 103)
      const snare = key === 'snare' || key === 'stick'
      const intensity = stripped ? 0.72 : peak ? 1 : 0.93
      if (key === 'kick') {
        if (club || velocity < 19 || (vapor && grid % 2 !== 0)) continue
        const v = (0.44 + 0.56 * force) * intensity
        hit('kick', at, v * (vapor ? 0.53 : 0.63), 0, vapor ? -5 : -3, 0.32, 1)
        if (originalKit) bassDrum(kit, at, v * (lofi ? 0.31 : 0.27), false)
      } else if (snare) {
        if (vapor && velocity < 48) continue
        const delay = lofi ? 0.025 : vapor ? 0.018 : 0.003
        const v = force ** 1.25 * intensity
        hit(
          key,
          at + delay,
          (club ? 0.225 : vapor ? 0.294 : 0.382) * v,
          -0.07,
          club ? 0.9 : vapor ? -4.1 : -2.2,
          club ? 0.13 : lofi ? 0.22 : 0.44,
          velocity >= 80 ? 1 : 0,
        )
        if (velocity > 54) {
          if (vapor) snareClap(at + delay + 0.01, 0.38 * v, true)
          if (lofi) hit('stick', at + delay + 0.012, 0.11 * v, 0.1, -3, 0.1)
        }
      } else {
        if ((early && (grid % 2 || club)) || (vapor && grid % 2) || key === 'crash') continue
        const v = (0.2 + 0.8 * force) * intensity
        const pan = key === 'ride' ? 0.36 : key === 'tom' ? -0.32 : 0.18
        const gain = key === 'tom' || key === 'floor' ? 0.2 : club ? 0.075 : vapor ? 0.074 : 0.125
        hit(
          key,
          at + (club ? 0 : 0.006),
          gain * v,
          pan,
          club ? 0.4 : lofi ? -3.3 : -5,
          key === 'open' ? 0.27 : 0.49,
        )
      }
    }
    if (down && !lofi) hit('crash', t, club ? 0.083 : 0.064, -0.21, vapor ? -6 : -1, 2.4)
    if (club && peak)
      for (const s of [3, 6, 9, 15]) hit('conga', tOf(s), s === 6 ? 0.101 : 0.062, -0.36, s % 2 ? -1 : 2, 0.2)
    // The electric bass returns to the same riff. Only the pickup at the end of
    // a phrase walks into the next root. Keep the low octave clear of the kick.
    part('bass')
    if (!dropOut || final) {
      let hits = club
        ? funkLines[groove]
        : vapor
          ? [
              [0, 7, 0],
              [8, 5, 0],
              [14, 1.3, 7],
            ]
          : [
              [0, 5.4, 0],
              [groove === 0 ? 8 : groove === 2 ? 6 : 9, 3.8, 0],
              [14, 1.3, 7],
            ]
      // A pickup follows the strongest syncopated kick, occasionally moving
      // to the fifth before walking into a new root. Leave room for the riff.
      const lastRoot = bars[bar - 1]?.root
      if (lofi && !final) {
        const lift = performance
          .filter(([dt, num, v]) => num === 36 && dt > 5100 && dt < 11500 && v > 35)
          .sort((a, b) => b[2] - a[2])[0]
        const tick = lift ? Math.round(lift[0] * 0.001) : hits[1][0]
        hits[0][1] = Math.min(tick - 0.7, 6.6)
        hits[1] = [tick, Math.min(3.9, 13.65 - tick), index % 4 === 2 || lastRoot === root ? 7 : 0]
        if (index % 4 === 1 && tick >= 9) hits.splice(1, 0, [tick - 1, 0.52, 12])
      }
      if (vapor && index % 2 === 1) {
        hits = [
          [0, 6.5, 0],
          [7, 2.4, 7],
          [10, 2.9, 12],
          [14, 1.3, 7],
        ]
      }
      if (club && index % 4 === 3)
        hits = hits
          .filter(([s]) => s < 12)
          .concat([
            [12, 1.2, b.third],
            [14, 1.4, 7],
          ])
      if (club && !final && !stripped && !build && index % 2 === 1) {
        const spaces = hits
          .map(([s, n], j) => [s + n, hits[j + 1]?.[0] ?? 16])
          .filter(([a, z]) => z - a > 1.3 && z < 14)
        if (spaces.length) play(bottom, 'ghost', tOf(spaces[0][1] - 1), 0, 0.072, 0.113, 0, 0, 0.03, 0, -1.3)
      }
      for (const [s, n, jump] of hits) {
        if (
          (cut && s >= 11) ||
          (final && s) ||
          (build && index >= 6) ||
          (!club && s === 14 && index % 2 === 0)
        )
          continue
        const pickup = !final && index % 4 === 3 && s >= 13
        const pitch = pickup ? bars[bar + 1].root - 1 : root + jump
        const short = s > 0 && n < 1
        const at = tOf(s) + r(-0.003, 0.003) + drift * 0.44 + feel.shift(s, 0)
        const len = final ? step * 9 : n * step * (club ? 0.86 : 1)
        const amp =
          (s === 0 ? 1 : short ? 0.41 : jump === 0 ? 0.85 : 0.78) * (stripped ? 0.74 : 1) * feel.gain(s)
        play(
          bottom,
          lofi && swing < 0.49 ? 'upright' : 'bass',
          at,
          pitch,
          len,
          (club ? 0.63 : lofi ? 0.56 : 0.41) * amp,
          0,
          club && s % 2 ? 1 : 0,
          club ? 0.031 : 0.138,
          pickup ? 0.39 : club && jump ? 0.22 : 0,
          0,
          vapor ? 3 : 0,
        )
        if (audible && !mix.bass)
          tone(bottom, at, pitch, len, amp * (club ? 0.128 : vapor ? 0.113 : 0.078), club ? 'pluck' : 'sub')
      }
    }
    part('chords')
    const endChord = final || (early && vapor)
    const chords = endChord
      ? [[0, 12]]
      : stripped
        ? [
            [0, 8.5],
            [10, 3.8],
          ]
        : club
          ? peak
            ? [
                [2, 0.94],
                [7, 1.6],
                [11, 0.88],
                [14, 1.15],
              ]
            : index % 2
              ? [
                  [3, 0.86],
                  [7, 1.3],
                  [13, 1.04],
                ]
              : [
                  [2, 0.94],
                  [11, 1.13],
                ]
          : vapor
            ? [
                [0, 13],
                [14, 1.4],
              ]
            : b.name === 'bridge' || end
              ? [
                  [0, 9],
                  [11, 3],
                ]
              : loops[groove]
    for (const [s, n] of chords) {
      if (
        (cut && s >= 11) ||
        (vapor && s === 14 && index % 2 === 0) ||
        (lofi && s > 0 && index % 4 === 3 && s < 9)
      )
        continue
      const time = tOf(s) + drift * 0.72 + feel.shift(s, 1) + r(-0.003, 0.003)
      const hand = feel.hand(s)
      if (main === 'piano' && s === 0 && index % 2 === 0)
        play(music, 'pedal', time + n * step, 0, 0.24, 0.017, -0.2)
      const answerNote = s > 0 && index % 2 === 1
      const attackKeys = answerNote && s >= 10 ? chord.slice(1) : chord
      const gap = club ? 0.004 : lofi ? 0.012 : 0.018
      for (const [j, key] of attackKeys.entries()) {
        const v =
          (club ? 0.154 : vapor ? 0.184 : 0.222) *
          (s === 0 || (club && s === 2) ? 1 : 0.74) *
          (j === 3 ? 1.12 : 0.94)
        play(
          music,
          main,
          time + (vapor ? 0.67 : 0.25) * gap * j + hand[j].offset,
          key,
          step * n * Math.min(0.98, 0.89 * hand[j].hold),
          v * hand[j].dynamic,
          (j - 1.75) * 0.18,
          club || (!vapor && peak && j === 3 && index % 2 === 0) ? 1 : 0,
          club ? 0.038 : lofi ? 0.11 : 0.42,
          0,
          0,
          vapor ? 5 : lofi ? 2 : 0,
        )
        if (audible && !mix.chords && vapor && s === 0 && (!quality.light || j === 0 || j === 3))
          tone(music, t + j * 0.013, key, step * 13.9, quality.light ? 0.046 : 0.038, 'pad', (j - 1.5) * 0.24)
        if (peak && lofi && s === 0)
          play(music, 'guitar', time + 0.01 + j * 0.015, key, step * (n + 0.7), 0.079, 0.41, 0, 0.2)
        if (peak && club && s === 7) play(music, 'clav', time, key, step * 0.75, 0.034, -0.27, 1, 0.075)
      }
    }
    // let the two chord instruments trade places on the way back in
    if ((b.name === 'bridge' || b.name === 'break') && !club && !final) {
      for (const [j, key] of chord.entries()) {
        const at = tOf([0, 3, 6, 10][j]) + drift
        play(
          music,
          lofi ? 'guitar' : 'pianet',
          at,
          key + (key < 59 ? 12 : 0),
          step * (5 - j * 0.6),
          0.195,
          0.35,
          0,
          0.26,
          0,
          0,
          vapor ? 5 : 1,
        )
      }
    }
    if (club && !stripped && !build) {
      for (const s of [1, 3, 6, 9, 10, 13, 15]) {
        if (cut && s >= 11) continue
        if (s === 3 || s === 10)
          for (let k = 1; k <= 3; k++)
            play(
              music,
              'guitar',
              tOf(s) + k * 0.006,
              chord[k] + (chord[k] < 58 ? 12 : 0),
              0.059,
              0.124,
              0.43,
              1,
              0.031,
            )
        else play(music, 'muted', tOf(s), 0, 0.05, 0.083, 0.46, 0, 0.023)
      }
    }
    part('lead')
    if (!cut && !early && !build) answer(song, bar, voice, music, tOf, step, play)
    for (const [k, [s, key, n]] of b.phrase.entries()) {
      if (cut && s >= 11) continue
      const a = feel.accents[k]
      const at = tOf(s) + drift * 0.85 + a.start + r(-0.003, 0.003)
      const length = n * step * (club ? 0.79 : vapor ? 0.975 : 1) * a.gate
      const v = (n <= 1 ? 0.8 : 1) * (peak ? 1.06 : 1) * (early ? 0.86 : 1) * a.dynamic
      const name = build ? 'clav' : voice
      const reed = name === 'tenor'
      const attack = at - (reed ? 0.023 : 0)
      if (name !== 'clav') {
        if (a.grace)
          play(
            music,
            name,
            attack - 0.054,
            key - 1,
            0.042,
            v * (reed ? 0.069 : 0.097),
            -0.105,
            0,
            0.028,
            0,
            0,
            vapor ? 3 : 1,
          )
        const amp = reed ? 0.234 : name === 'vibes' ? 0.296 : club ? 0.416 : vapor ? 0.338 : 0.357
        const off = a.legato
          ? reed
            ? 0.034
            : 0.064
          : club
            ? 0.061
            : name === 'vibes'
              ? 0.58
              : vapor
                ? 0.35
                : 0.172
        play(
          music,
          name,
          attack,
          key,
          length,
          v * amp,
          -0.112,
          club || (!reed && a.dynamic > 1.14 && n > 1) ? 1 : 0,
          off,
          reed ? (a.scoop ? 0.65 : 0.17) : name === 'guitar' && a.scoop ? 0.45 : 0,
          0,
          vapor ? 4 : lofi ? 1 : 0,
        )
      }
      if (club && (name === 'clav' || peak))
        play(music, 'clav', at, key, length, v * (name === 'clav' ? 0.136 : 0.061), -0.13, 1, 0.083)
      if (vapor && !a.legato)
        play(music, 'wurli', at + 0.035, key, length, v * 0.136, 0.27, 1, 0.32, 0, -0.055, 5)
      if (peak && lofi && n > 2 && name !== 'piano')
        play(music, 'piano', at + 0.025, key, length, v * 0.119, 0.22, 0, 0.21)
    }
  }
  for (; bar < first; bar++) arrange(0)
  return function nextBar(settings?: BandMix) {
    const b = bars[bar]
    arrange(0, settings)
    const audio = mix(buses, b.frames, b)
    for (const pair of buses) for (const bus of pair) carry(bus, b.frames)
    bar++
    return audio
  }
}
// Tape delay lines persist across render boundaries. The short head
// adds pitch movement and a second, wider head creates the vaporwave chorus.
function tap(line: Float32Array, head: number, delay: number) {
  const p = head - delay + 2048
  const i = p | 0
  return line[i & 2047] + (p - i) * (line[(i + 1) & 2047] - line[i & 2047])
}
function consoleMix(song: ProducedScore, quality: Quality, cursor: number) {
  const { meta, side, hue } = song
  const lofi = side === 0,
    vapor = side === 1,
    club = side === 2
  const air = room(vapor)
  const vinyl = dice(meta.seed ^ 0xb00b)
  const tapeL = new Float32Array(2048),
    tapeR = new Float32Array(2048)
  const beat = ((SR * 60) / meta.tempo) * (song.stretch || 1)
  const length = Math.round(beat * (lofi ? 0.75 : vapor ? 0.75 : 0.375))
  const echoL = new Float32Array(length),
    echoR = new Float32Array(length)
  let e = 0,
    h = 0,
    loL = 0,
    loR = 0,
    dL = 0,
    dR = 0,
    click = 0,
    noise = 0,
    width = quality.light ? 0 : 1,
    cut = 0.15
  const send = lofi ? 0.113 : vapor ? 0.34 : 0.145
  const drive = lofi ? 1.56 : vapor ? 1.23 : 1.28
  const rate = (vapor ? 0.27 : 0.49) + hue * 0.12
  const trim = [1.09, 1.211, 0.903][side]
  const pumping = Float32Array.from({ length: 2049 }, (_, i) => {
    const phase = i / 2048
    const rise = Math.max(0, (phase - 0.977) / 0.023)
    return Math.max(Math.exp(-phase * (club ? 7 : 4)), rise * rise * (3 - 2 * rise))
  })
  return ([[dl, dr], [bl, br], [ml, mr]]: Stereo[], frames: number, b: ProducedBar): Stereo => {
    // Give each broadcast bar its own crackle pattern, so late arrivals
    // get the same noise without running the earlier per-sample draws.
    const random = song.stretch ? dice(meta.seed ^ 0xb00b ^ cursor).random : vinyl.random
    const left = new Float32Array(frames),
      right = new Float32Array(frames)
    const half = b.name === 'break' || (b.name === 'outro' && b.index >= 4)
    const filter = lofi ? 0.48 + hue * 0.13 : vapor ? 0.55 : 0.88
    const target = filter * (half ? 0.41 : b.name === 'intro' && b.index < 4 ? 0.81 : 1)
    for (let i = 0; i < frames; i++, cursor++) {
      const k = cursor / SR
      const age = cursor - SR * attackOffset
      const phase = age / beat - Math.floor(age / beat)
      // Ease the gain toward the kick over a few milliseconds. A step
      // discontinuity here would click even if the beat had no transient.
      const duck = pumping[(phase * 2048) | 0]
      const pump = 1 - duck * (club ? (b.name === 'break' && b.index < 4 ? 0.08 : 0.59) : vapor ? 0.14 : 0)
      const wow = wave(k * cycle * rate)
      const slip = club
        ? 0
        : 160 + (vapor ? 49 : 29) * wow + 4 * wave(k * cycle * 3.4) + 1.08 * wave(k * cycle * 8.15)
      const motion = club
        ? 1
        : vapor
          ? 0.98 + 0.063 * wave(k * cycle * 1.98)
          : 0.987 + 0.053 * wave(k * cycle * 3.23)
      tapeL[h] = ml[i]
      tapeR[h] = mr[i]
      let L = club ? ml[i] : tap(tapeL, h, slip) * motion
      let R = club ? mr[i] : tap(tapeR, h, slip) * motion
      if (vapor && (!quality.light || width > 0.00005)) {
        width += 0.001 * ((quality.light ? 0 : 1) - width)
        const shift = 74 * wave(k * cycle * 0.44)
        L += width * 0.39 * tap(tapeR, h, 711 + shift)
        R += width * 0.39 * tap(tapeL, h, 831 - shift)
      }
      h = (h + 1) & 2047
      dL += 0.244 * (echoL[e] - dL)
      dR += 0.244 * (echoR[e] - dR)
      echoL[e] = L * send + (vapor ? 0.51 : 0.26) * dR
      echoR[e] = R * send + (vapor ? 0.51 : 0.26) * dL
      e = (e + 1) % length
      const echo = half ? 1.24 : 1
      // Fade a slice out on beats three and four before a change. The delay
      // return survives the cut. Lift the filter through a club build.
      if (b.index === 7 && (b.name === 'build' || b.name === 'bridge' || b.name === 'groove')) {
        const remaining = (frames - i) / beat
        const mute = Math.min(1, Math.max(0, (remaining - (club ? 0.94 : 1.75)) * 8))
        L *= mute
        R *= mute
      }
      cut +=
        0.000074 *
        ((b.name === 'build' ? target * (0.29 + 0.71 * (b.index / 8 + i / (8 * frames))) : target) - cut)
      if (!club) {
        const n = random() - 0.5
        if (lofi && random() < 0.00021) click = 0.062 * (random() - 0.5)
        click *= 0.81
        noise += 0.29 * ((lofi ? 0.011 : 0.005) * n - noise)
      }
      const l = dl[i] + (bl[i] + L + echo * dR) * pump + click + noise
      const r = dr[i] + (br[i] + R + echo * dL) * pump + click * 0.68 + noise
      loL += cut * (l - loL)
      loR += cut * (r - loR)
      left[i] = Math.tanh(loL * drive) * 0.82
      right[i] = Math.tanh(loR * drive) * 0.82
    }
    air(left, right, frames, trim)
    return [left, right]
  }
}
