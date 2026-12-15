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
// Fixed harmonic stacks for the Lo-fi synth and pad, read like the sine table.
const partials = (weights: number[]) =>
  Float32Array.from({ length: cycle }, (_, i) =>
    weights.reduce((sum, w, k) => sum + w * Math.sin(((k + 1) * i * 2 * Math.PI) / cycle), 0),
  )
const bloom = partials([0, 0.5, 0.3, 0.17, 0.1]),
  round = partials([0, 0.42, 0.16]),
  padNear = partials([1, 0.24, 0.18]),
  padFar = partials([0.65, 0.24, 0, 0.16])
function strike(pair: Stereo, at: number, length: number, draw: (t: number, i: number) => void) {
  const start = Math.max(0, Math.round((at + attackOffset) * SR)),
    n = Math.min(pair[0].length - start, Math.ceil(length * SR))
  for (let i = 0; i < n; i++) draw(i / SR, start + i)
}
// The Lo-fi kick sits deeper and rings longer than the vaporwave one, so the
// tape has something below the bass guitar to lean on.
function bassDrum(pair: Stereo, at: number, level: number, club: boolean, deep = false) {
  let phase = 0
  const fall = club ? 56 : 36
  const length = club ? 0.43 : deep ? 0.45 : 0.34
  strike(pair, at, length, (t, i) => {
    phase +=
      (cycle / SR) * ((club ? 49 : deep ? 45 : 55) + 105 * Math.exp(-fall * t) + 890 * Math.exp(-1100 * t))
    const body =
      Math.tanh(1.82 * wave(phase)) * Math.min(1, t * 2600) * Math.exp(-(club ? 8.7 : deep ? 7.4 : 11) * t)
    const x = level * body * Math.min(1, (length - t) * 55)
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
// The Lo-fi synth: two oscillators a few cents apart, one leaning to each
// side. Each song picks one of three tones (Palette.synthTone):
// 0: each note opens bright and closes to a mellow hum, with a slow vibrato
//    that arrives after the note has settled.
// 1: warmer and rounder, with fewer upper harmonics, a slower attack and a
//    wider detune.
// 2: a soft bell-like pluck that fades within a beat or so.
function synth(
  pair: Stereo,
  at: number,
  note: number,
  length: number,
  level: number,
  pan: number,
  tone: number,
) {
  if (tone === 1) return warmSynth(pair, at, note, length, level * 1.18, pan)
  if (tone === 2) return bellSynth(pair, at, note, length, level * 1.3, pan)
  const step = (cycle / SR) * 440 * 2 ** ((note - 69) / 12)
  const release = 0.24
  const a = level * Math.sqrt(1 - pan),
    b = level * Math.sqrt(1 + pan)
  const settle = Math.exp(-2.6 / SR),
    close = Math.exp(-7 / SR)
  // Soften the upper harmonics on high notes so hooks stay warm.
  const tilt = Math.max(0.35, Math.min(1, (82 - note) / 14))
  let x = 0,
    y = cycle * 0.31,
    volume = 1,
    bright = 1
  const voice = (p: number) => wave(p) + (0.22 + 0.78 * bright) * tilt * bloom[(p | 0) & mask]
  strike(pair, at, length + release, (t, i) => {
    const env =
      Math.min(1, t / 0.016) * volume * Math.max(0, Math.min(1, (length + release - t) / release)) ** 2
    volume = 0.38 + (volume - 0.38) * settle
    bright *= close
    const bend = 1 + 0.0042 * Math.min(1, Math.max(0, (t - 0.18) * 3)) * wave(t * 5.2 * cycle)
    x += step * bend * 1.0021
    y += step * bend * 0.9979
    const near = voice(x),
      far = voice(y)
    pair[0][i] += a * env * (near + 0.4 * far)
    pair[1][i] += b * env * (far + 0.4 * near)
  })
}
function warmSynth(pair: Stereo, at: number, note: number, length: number, level: number, pan: number) {
  const step = (cycle / SR) * 440 * 2 ** ((note - 69) / 12)
  const release = 0.3
  const a = level * Math.sqrt(1 - pan),
    b = level * Math.sqrt(1 + pan)
  const settle = Math.exp(-2 / SR),
    close = Math.exp(-4 / SR)
  let x = 0,
    y = cycle * 0.27,
    volume = 1,
    bright = 1
  const voice = (p: number) => wave(p) + (0.1 + 0.32 * bright) * round[(p | 0) & mask]
  strike(pair, at, length + release, (t, i) => {
    const env =
      Math.min(1, t / 0.04) * volume * Math.max(0, Math.min(1, (length + release - t) / release)) ** 2
    volume = 0.5 + (volume - 0.5) * settle
    bright *= close
    const bend = 1 + 0.0036 * Math.min(1, Math.max(0, (t - 0.25) * 2.5)) * wave(t * 4.6 * cycle)
    x += step * bend * 1.0034
    y += step * bend * 0.9966
    const near = voice(x),
      far = voice(y)
    pair[0][i] += a * env * (near + 0.5 * far)
    pair[1][i] += b * env * (far + 0.5 * near)
  })
}
function bellSynth(pair: Stereo, at: number, note: number, length: number, level: number, pan: number) {
  const pitch = note > 80 ? note - 12 : note
  const step = (cycle / SR) * 440 * 2 ** ((pitch - 69) / 12)
  const ring = Math.min(length, 0.5) + 0.32
  const a = level * Math.sqrt(1 - pan),
    b = level * Math.sqrt(1 + pan)
  const fade = Math.exp(-5.5 / SR),
    shine = Math.exp(-24 / SR)
  const tilt = Math.max(0.25, Math.min(1, (80 - pitch) / 14))
  const oct = 0.3 * (0.45 + 0.55 * tilt)
  const chime = 0.03 * tilt
  let x = 0,
    y = cycle * 0.19,
    volume = 1,
    bright = 1
  strike(pair, at, ring, (t, i) => {
    const env = Math.min(1, t / 0.004) * volume * Math.min(1, (ring - t) * 12)
    volume *= fade
    bright *= shine
    x += step * 1.0012
    y += step * 0.9988
    const near = wave(x) + bright * (oct * wave(2 * x) + chime * wave(x * 4.2)),
      far = wave(y) + bright * oct * wave(2 * y)
    pair[0][i] += a * env * (near + 0.35 * far)
    pair[1][i] += b * env * (far + 0.35 * near)
  })
}
// The Lo-fi pad: the same voice as tone(..., 'pad'), read from its stacks.
function lofiPad(pair: Stereo, at: number, note: number, length: number, level: number, pan: number) {
  const step = (cycle / SR) * 440 * 2 ** ((note - 69) / 12)
  const attack = 0.32,
    release = 1.35
  const a = level * Math.sqrt(1 - pan),
    b = level * Math.sqrt(1 + pan)
  const damp = Math.exp(-0.13 / SR)
  let x = 0,
    y = cycle * 0.213,
    z = cycle * 0.413,
    volume = 1
  strike(pair, at, length + release, (t, i) => {
    const env =
      Math.min(1, t / attack) * volume * Math.max(0, Math.min(1, (length + release - t) / release)) ** 2
    volume *= damp
    x += step
    y += step * 1.0048
    z += step * 0.9958
    const c = padNear[(x | 0) & mask]
    pair[0][i] += a * env * (c + padFar[(y | 0) & mask])
    pair[1][i] += b * env * (c + padFar[(z | 0) & mask])
  })
}
// Chord tones for the synth to walk through where the lead rests.
const walks = [
  [0, 1, 2, 3, 2, 1],
  [3, 2, 1, 0, 1, 2],
  [0, 2, 1, 3, 2, 1],
  [1, 3, 2, 1, 0, 2],
]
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
const dusty: Partial<Record<Voice, Voice>> = {
  kick: 'thump',
  snare: 'crack',
  stick: 'knock',
  hat: 'tick',
  foot: 'tick',
}
// Lo-fi keys hold a chord and answer it once, leaving the middle of the bar
// to the melody.
const beds = [
  [
    [0, 9.2],
    [10, 4],
  ],
  [
    [0, 12.2],
    [13, 2],
  ],
  [
    [0, 5.4],
    [6, 8],
  ],
  [
    [0, 8.3],
    [9, 5.5],
  ],
]
const denseBeds = [
  [
    [
      [0, 5.2],
      [6, 3.6],
      [10, 4.2],
    ],
    [
      [0, 4.5],
      [6, 2.8],
      [10, 2.5],
      [13, 2.2],
    ],
  ],
  [
    [
      [0, 5.8],
      [7, 3.8],
      [12, 3.0],
    ],
    [
      [0, 4.2],
      [6, 3.5],
      [11, 2.2],
      [14, 1.8],
    ],
  ],
  [
    [
      [0, 4.5],
      [5, 4.2],
      [10, 4.2],
    ],
    [
      [0, 5.2],
      [6, 3.2],
      [10, 3.0],
      [14, 1.6],
    ],
  ],
  [
    [
      [0, 5.4],
      [6, 3.2],
      [10, 4.4],
    ],
    [
      [0, 3.8],
      [5, 3.6],
      [9, 3.0],
      [13, 2.2],
    ],
  ],
]
// Offbeat comping rhythms explicitly offset from the main keys beds.
const compStabs = [
  [4, 14],
  [6, 10],
  [3, 11],
  [4, 13],
]
const compArps = [
  [3, 7, 11, 14],
  [3, 6, 10, 14],
  [3, 8, 11, 14],
  [3, 6, 12, 14],
]
const lofiRanges: Partial<Record<Voice, [number, number]>> = {
  archtop: [44, 75],
  nylon: [44, 75],
  tenor: [48, 74],
  harmon: [58, 78],
  harp: [52, 79],
  guitar: [50, 77],
  wurli: [48, 78],
  pianet: [48, 78],
  parlor: [48, 79],
  vibes: [62, 80],
}
function fitNote(midi: number, low: number, high: number): number {
  let n = midi
  while (n < low) n += 12
  while (n > high) n -= 12
  return Math.max(low, Math.min(high, n))
}
// Three-note drop-2 shell voicing for hollow-body archtop guitar (MIDI 45-72).
function archtopVoicing(chord: number[]): number[] {
  const raw = chord.length >= 4 ? [chord[2] - 12, chord[0], chord[3]] : chord.slice(0, 3)
  return raw.map((n) => fitNote(n, 45, 72)).sort((a, b) => a - b)
}
// Derive a 0-4 energy arc per 4-bar unit from the blueprint's density and loud
// terciles, shaping the intro, early build, mid-song breakdowns, outro and final chorus peak.
export function lofiEnergies(bars: ProducedBar[]): number[] {
  const unitCount = Math.ceil(bars.length / 4)
  const hookLastUnits: number[] = []
  let firstMel = -1
  let firstHookEnd = Infinity
  for (let u = 0; u < unitCount; u++) {
    const b = bars[u * 4]
    if (firstMel === -1 && (b.role === 'A' || b.role === 'B' || b.role === 'C' || b.role === 'D'))
      firstMel = u
    if (b.hook && (b.occurrence ?? 0) === 0 && (b.run ?? 0) === (b.runLength ?? 1) - 1) firstHookEnd = u
    if (b.hook && b.lastOccurrence) hookLastUnits.push(u * 4)
  }
  const earlyEnd = firstMel >= 0 ? Math.max(firstHookEnd, firstMel + 2) : firstHookEnd
  const maxHookLast = hookLastUnits.length
    ? Math.max(...hookLastUnits.map((i) => (bars[i].density ?? 1) + (bars[i].loud ?? 1)))
    : 0
  const unitE = new Array<number>(unitCount)
  for (let u = 0; u < unitCount; u++) {
    const b = bars[u * 4]
    const dl = (b.density ?? 1) + (b.loud ?? 1)
    let energy = dl
    if (b.role === 'i') {
      const run = b.run ?? 0
      energy = run === 0 ? 0 : Math.max(1, Math.min(energy, 2))
    } else if (b.role === 'o') {
      const rem = (b.runLength ?? 1) - 1 - (b.run ?? 0)
      energy = rem === 0 ? 0 : 1
    } else if (b.role === 'x') {
      if ((b.density ?? 0) === 0) energy = (b.run ?? 0) === 0 ? 0 : 1
      else if (
        firstMel >= 0 &&
        u > firstMel + 2 &&
        (u > firstHookEnd || (b.occurrence ?? 0) > 0 || u >= firstMel + 6)
      ) {
        energy = (b.run ?? 0) === 0 && dl <= 3 ? 1 : Math.min(2, Math.max(1, dl - 1))
      } else energy = Math.max(1, Math.min(energy, 3))
    } else if (b.hook && b.lastOccurrence && (firstMel < 0 || u >= firstMel + 2)) {
      if (dl >= 3 || (maxHookLast < 3 && dl === maxHookLast)) energy = 4
      else if (dl === 2) energy = 3
      else energy = Math.min(4, Math.max(2, dl + 1))
    } else if (u === firstMel) {
      // Never drop the kick when the first melodic theme enters.
      energy = 2
    } else if (firstMel >= 0 && u === firstMel + 1) {
      // Second melodic unit (~25 s): lift to full kit on a hook, section change, or active blueprint.
      energy = b.hook || (b.run ?? 0) === 0 || dl >= 1 ? 3 : 2
    } else if (firstMel >= 0 && u === firstMel + 2) {
      // Third melodic unit (~37 s): full kit has definitely arrived.
      energy = 3
    } else if (u <= earlyEnd && (b.occurrence ?? 0) === 0) {
      energy = b.hook ? Math.max(2, Math.min(3, dl + 1)) : Math.max(2, Math.min(3, energy))
      if ((b.run ?? 0) > 0 && unitE[u - 1] > energy && !b.hook) energy = unitE[u - 1]
    } else {
      energy = Math.min(energy, 3)
      // After the first hook, let quiet sections drop to energy 1 for real contrast.
      const floor = dl <= 1 ? 1 : 2
      energy = Math.max(floor, energy)
    }
    unitE[u] = energy
  }
  // Hold the peak for at most four units; a longer final hook builds into it.
  for (let u = unitCount - 1, held = 0; u >= 0; u--) {
    held = unitE[u] === 4 ? held + 1 : 0
    if (held > 4) unitE[u] = 3
  }
  for (let u = 1; u < unitCount; u++) {
    if ((bars[u * 4].run ?? 0) > 0 && unitE[u - 1] - unitE[u] > 2) unitE[u] = unitE[u - 1] - 2
  }
  const out = new Array<number>(bars.length)
  for (let u = 0; u < unitCount; u++) {
    for (let k = 0; k < 4 && u * 4 + k < bars.length; k++) out[u * 4 + k] = unitE[u]
  }
  return out
}
// The Lo-fi intro hears the beat through a wall: the kit plays its energy-2
// groove (kick, soft snare, hats) and the bass long roots until bar 4 sweeps
// the filter open for the first theme. The final outro unit mirrors it and
// closes the wall again. `beat` marks bars that play that groove; `wall` holds
// each bar's filter amount (1 muffled, 0 open) at its start and end.
function lofiWalls(bars: ProducedBar[]) {
  const beat = bars.map(() => false)
  const wall = bars.map((): [number, number] => [0, 0])
  bars.forEach((b, j) => {
    const runLength = b.runLength ?? 1,
      run = b.run ?? 0
    if (b.role === 'i' && run === 0) {
      beat[j] = true
      wall[j] = j % 4 === 3 ? [1, 0] : [1, 1]
    } else if (b.role === 'o' && run === runLength - 1) {
      beat[j] = !b.final
      const k = j % 4
      wall[j] = k === 0 ? [0, 0.6] : k === 1 ? [0.6, 1] : [1, 1]
    }
  })
  return { beat, wall }
}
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
  source: Play<Stereo>,
  first: number,
  beginBar: (index: number, mix: BandMix, kit: Stereo, time: (s: number) => number) => void,
  part: (next: keyof BandMix) => void,
  substitute: (
    stereo: Stereo,
    at: number,
    pitch: number,
    length: number,
    level: number,
    pan: number,
    release: number,
  ) => void,
) {
  const { meta, side, bars, drums, swing, offset } = song
  const { tempo, groove } = meta
  const lofi = side === 0,
    vapor = side === 1,
    club = side === 2
  const main = song.main
  const energies = lofi ? lofiEnergies(bars) : []
  const walls = lofi ? lofiWalls(bars) : undefined
  const play: Play<Stereo> = lofi ? (bus, name, ...rest) => source(bus, dusty[name] ?? name, ...rest) : source
  const { random, advance } = dice(meta.seed ^ 0xfad103)
  const step = (15 / tempo) * (song.stretch || 1)
  const r = (a: number, b: number) => a + (b - a) * random()
  const cursor = bars.slice(0, first).reduce((sum, b) => sum + b.frames, 0)
  const mix = consoleMix(song, quality, cursor, energies, walls?.wall)
  const clock = bandClock(song)
  let bar = 0
  // Lo-fi keeps its lead on a bus of its own, clear of the filter on the keys.
  const buses: Stereo[] = Array.from({ length: lofi ? 4 : 3 }, () => [
    new Float32Array(9 * SR),
    new Float32Array(9 * SR),
  ])
  function arrangeLofi(mix: BandMix = {}) {
    const b = bars[bar]
    const { root, chord, final } = b
    const [kit, bottom, music, front] = buses
    const audible = bar >= first
    const originalKit = audible && !mix.drums
    const performance = drums[(bar + offset) % drums.length]
    const feel = clock(bar, performance)
    const palette = song.palette!
    const energy = energies[bar]
    // Behind the wall (intro, final outro unit) the kit plays its energy-2
    // groove and the bass holds long roots.
    const groove2 = walls!.beat[bar]
    const kitE = groove2 ? 2 : energy,
      bassE = groove2 ? 1 : energy
    // The bar where the wall opens for the first theme.
    const sweep = walls!.wall[bar][0] === 1 && walls!.wall[bar][1] === 0
    const loud = b.loud ?? 1
    const density = b.density ?? 1
    const barInUnit = bar % 4
    const isRunEnd =
      !final && barInUnit === 3 && (b.run ?? 0) === (b.runLength ?? 1) - 1 && bar + 1 < bars.length
    const isRunStart = barInUnit === 0 && (b.run ?? 0) === 0 && bar > 0
    const nextE = isRunEnd ? energies[bar + 1] : energy
    const prevE = isRunStart ? energies[bar - 1] : energy
    const leadIn = isRunEnd && nextE > energy
    const ringOut = isRunEnd && nextE < energy
    const kitPause = leadIn && energy >= 2
    // The kit drops out for the last beat before the first theme, with a fill.
    const drumBreak = kitPause || sweep
    const pickup = (leadIn && (energy <= 1 ? nextE >= 2 : nextE >= 3)) || sweep
    const arrival = isRunStart && energy > prevE && energy >= 3
    const solo = b.voices === 2
    const effLoud = energy <= 1 ? 0 : energy === 4 ? Math.max(loud, 1) : loud
    // The last hook, the fullest moment, sits a little above the rest.
    const loudScale = [0.8, 0.94, 1.07][effLoud] * (energy === 4 ? 1.06 : 1)
    const soloRoom = solo ? 0.86 : 1
    const tOf = (s: number) => step * (s + (s % 2 === 1 ? 0.11 + 0.12 * swing : 0))
    beginBar(bar, mix, kit, tOf)
    const drift = 0.018 + 0.012 * swing
    const hit = (name: Voice, at: number, v: number, pan: number, detune: number, len: number, layer = 0) =>
      play(kit, name, at, 0, len, v, pan, layer, 0.06, 0, detune)

    // 1. Drums driven by energy (0: none, 1: hats+stick, 2: kick+soft snare+hats,
    // 3: full kit without ghosts/open hats, 4: full kit with ghosts, open hats and firmer touch).
    if (!final && kitE >= 1) {
      let sawGhost = false
      let sawOpen = false
      for (const [stamp, number, velocity] of performance) {
        const key = kits[number],
          s = stamp / 1000,
          grid = Math.round(s)
        if (!key || key === 'crash' || (drumBreak && s >= 11.5)) continue
        const at = Math.max(-0.052, step * s)
        const force = Math.min(1, velocity / 103)
        const snare = key === 'snare' || key === 'stick'
        const tailAtten = ringOut && s >= 12 ? 0.62 : 1
        const scale = loudScale * soloRoom * tailAtten
        if (key === 'kick') {
          if (kitE < 2 || velocity < (kitE >= 4 ? 15 : kitE === 3 ? 19 : 24)) continue
          const eGain = kitE === 2 ? 0.72 : kitE === 3 ? 0.86 : 0.94
          const v = (0.44 + 0.56 * force) * eGain * scale
          hit(
            'kick',
            at,
            v * 0.54,
            0,
            -1,
            0.32,
            kitE >= 4 ? (force < 0.65 ? 0 : 1) : kitE === 3 && force >= 0.8 ? 1 : 0,
          )
          if (originalKit) bassDrum(kit, at, v * (kitE === 2 ? 0.38 : kitE === 3 ? 0.4 : 0.42), false, true)
        } else if (snare) {
          if (kitE === 1) {
            if (velocity < 48 && grid !== 4 && grid !== 12) continue
            hit('stick', at + 0.025, 0.32 * force ** 1.1 * scale, 0.06, -2.5, 0.14, 0)
          } else if (kitE === 2) {
            if (velocity < 48) continue
            hit('snare', at + 0.025, 0.43 * 0.73 * force ** 1.25 * scale, -0.07, -1, 0.28, 0)
          } else if (kitE === 3) {
            if (velocity < 32) continue
            const v = force ** 1.25 * 0.92 * scale
            hit(key, at + 0.025, 0.43 * v, -0.07, -1, 0.3, velocity >= 80 ? 1 : 0)
            if (velocity > 54) hit('stick', at + 0.037, 0.11 * v, 0.1, -3, 0.1)
          } else {
            const ghost = velocity < 48
            if (ghost) sawGhost = true
            const v = (ghost ? Math.max(0.22, force ** 1.1) * 0.54 : force ** 1.25 * 1.05) * scale
            hit(key, at + 0.025, 0.43 * v, -0.07, -1, ghost ? 0.18 : 0.3, !ghost && velocity >= 72 ? 1 : 0)
            if (velocity > 54) hit('stick', at + 0.037, 0.11 * v, 0.1, -3, 0.1)
          }
        } else {
          const isHat = key === 'hat' || key === 'foot'
          const isOpen = key === 'open'
          if (kitE === 1 && (!isHat || (grid % 2 !== 0 && velocity < 56))) continue
          if (kitE === 2 && !isHat && !isOpen) continue
          const playKey: Voice = isOpen && kitE < 4 ? 'hat' : key
          if (isOpen && kitE >= 4) sawOpen = true
          const v = (0.2 + 0.8 * force) * scale
          const pan = playKey === 'ride' ? 0.36 : playKey === 'tom' ? -0.32 : 0.18
          const hatGain = [0.14, 0.066, 0.094, 0.066][grid & 3]
          const eGain = kitE === 1 ? 0.68 : kitE === 2 ? 0.82 : kitE === 3 ? 1.04 : 1.28
          const gain =
            playKey === 'tom' || playKey === 'floor'
              ? 0.2 * (kitE >= 4 ? 1.05 : 0.92)
              : playKey === 'hat' || playKey === 'foot'
                ? hatGain * eGain
                : playKey === 'open'
                  ? 0.125 * eGain
                  : 0.125 * (kitE >= 4 ? 1.08 : 0.92)
          hit(
            playKey,
            at + 0.006,
            gain * v,
            pan,
            playKey === 'hat' || playKey === 'foot' ? -1 : -3.3,
            playKey === 'open' ? 0.28 : 0.49,
            (grid & 3) === 0 && kitE >= 3 ? 1 : 0,
          )
        }
      }
      // Ensure every groove gets ghost-note and open-hat lift at energy 4.
      if (kitE >= 4 && !drumBreak && barInUnit % 2 === 1) {
        if (!sawGhost) hit('snare', tOf(7) + 0.025, 0.095 * loudScale * soloRoom, -0.08, -1, 0.16, 0)
        if (!sawOpen) hit('open', tOf(14) + 0.006, 0.096 * loudScale * soloRoom, 0.18, -3.3, 0.26, 0)
      }
    }
    if (pickup) {
      hit('stick', tOf(14) + 0.022, 0.15 * loudScale, 0.06, -2, 0.12)
      hit(
        nextE >= 3 ? 'snare' : 'stick',
        tOf(15) + 0.022,
        (nextE >= 3 ? 0.22 : 0.18) * loudScale,
        -0.05,
        -1,
        0.22,
      )
    }
    if (arrival && !final) {
      hit(
        energy >= 4 ? 'ride' : 'open',
        0.006,
        (energy >= 4 ? 0.076 : 0.062) * loudScale,
        0.24,
        -2.5,
        energy >= 4 ? 0.95 : 0.28,
      )
    }

    // 2. Bass driven by energy and palette.bass (0: out, 1: long roots, 2+: normal line, hook: extra movement).
    part('bass')
    const bassVoice = palette.bass
    if (final) {
      const at = tOf(0) + r(-0.003, 0.003) + drift * 0.44 + feel.shift(0, 0)
      const amp = feel.gain(0) * loudScale
      play(bottom, bassVoice, at, root, step * 9, 0.46 * amp, 0, 0, 0.138, 0, 0, 0)
      if (audible && !mix.bass) tone(bottom, at, root, step * 9, amp * 0.09, 'sub')
    } else if (bassE === 0) {
      // Bass rests at energy 0, but an explicit listener override still plays a soft root
      // without touching the original player's RNG state.
      substitute(bottom, tOf(0) + drift * 0.44, root, step * 13.5, 0.38, 0, 0.138)
    } else {
      let hits: [number, number, number][]
      if (bassE === 1) {
        hits = [[0, 13.5, 0]]
        if (barInUnit === 3 && (nextE >= 1 || walls!.beat[bar + 1]) && !ringOut) hits.push([14, 1.5, 7])
      } else {
        hits = [
          [0, 5.4, 0],
          [groove === 0 ? 8 : groove === 2 ? 6 : 9, 3.8, 0],
          [14, 1.3, 7],
        ]
        const lastRoot = bars[bar - 1]?.root
        const lift = performance
          .filter(([dt, num, v]) => num === 36 && dt > 5100 && dt < 11500 && v > 35)
          .sort((a, b) => b[2] - a[2])[0]
        const tick = lift ? Math.round(lift[0] * 0.001) : hits[1][0]
        hits[0][1] = Math.min(tick - 0.7, 6.6)
        hits[1] = [tick, Math.min(3.9, 13.65 - tick), barInUnit === 2 || lastRoot === root ? 7 : 0]
        if (barInUnit === 1 && tick >= 9) hits.splice(1, 0, [tick - 1, 0.52, 12])
        if (b.hook || bassE >= 4) {
          if (barInUnit % 2 === 0 && tick >= 8) {
            hits[0][1] = Math.min(hits[0][1], tick - 2.3)
            hits.splice(1, 0, [tick - 2, 1.4, b.fifth])
          } else if (barInUnit === 3 && tick <= 10) {
            hits[1][1] = Math.min(hits[1][1], 11.6 - tick)
            hits.splice(2, 0, [12, 1.6, b.third])
          }
        }
      }
      const bassLevel = [0, 0.55, 0.49, 0.51, 0.53][bassE] * loudScale
      const subLevel = [0, 0.088, 0.09, 0.108, 0.116][bassE] * loudScale
      for (const [s, n, jump] of hits) {
        if ((kitPause && s >= 12) || (bassE >= 2 && s === 14 && barInUnit % 2 === 0)) continue
        const endWalk = barInUnit === 3 && s >= 13 && bar + 1 < bars.length
        const pitch = endWalk ? bars[bar + 1].root - 1 : root + jump
        const short = s > 0 && n < 1
        const at = tOf(s) + r(-0.003, 0.003) + drift * 0.44 + feel.shift(s, 0)
        const len = n * step
        const amp = (s === 0 ? 1 : short ? 0.41 : jump === 0 ? 0.85 : 0.78) * feel.gain(s)
        play(bottom, bassVoice, at, pitch, len, bassLevel * amp, 0, 0, 0.138, endWalk ? 0.39 : 0, 0, 0)
        if (audible && !mix.bass) tone(bottom, at, pitch, len, amp * subLevel, 'sub')
      }
    }

    // 3. Keys (palette.keys) + optional pad & comp under chords.
    part('chords')
    const keysVoice = palette.keys
    const isArchtop = keysVoice === 'archtop'
    const isNylon = keysVoice === 'nylon'
    const isGuitarKeys = isArchtop || isNylon
    const isParlor = keysVoice === 'parlor'
    const isPianet = keysVoice === 'pianet'
    const [kLow, kHigh] = lofiRanges[keysVoice] ?? [48, 78]
    const voiced = isGuitarKeys ? archtopVoicing(chord) : chord.map((n) => fitNote(n, kLow, kHigh))
    const chordRhythm = final
      ? [[0, 12]]
      : ringOut
        ? [[0, 14.5]]
        : density === 0
          ? [[0, 13.5]]
          : density === 1
            ? barInUnit === 3
              ? [[0, 11.5]]
              : beds[groove]
            : barInUnit === 3
              ? [
                  [0, 7.5],
                  [9, 4.5],
                ]
              : denseBeds[groove][barInUnit % 2]
    const bareKeysBoost = energy === 0 && b.voices === 0 ? 1.25 : 1
    // With the muffled beat under them the keys need less of a push.
    const wallKeys = groove2 && energy === 0 ? 0.88 : 1
    const keysGain =
      0.35 *
      [1.45, 1.15, 0.97, 1.0, 1.04][energy] *
      loudScale *
      bareKeysBoost *
      wallKeys *
      (solo ? (b.lead === keysVoice ? 0.8 : 0.86) : 1) *
      (isGuitarKeys ? 1.28 : 1)
    for (const [s, n] of chordRhythm) {
      if (kitPause && s >= 12) continue
      const time = tOf(s) + drift * 0.72 + feel.shift(s, 1) + r(-0.003, 0.003)
      const hand = feel.hand(s)
      if (isParlor && s === 0 && barInUnit % 2 === 0)
        play(music, 'pedal', time + n * step, 0, 0.24, 0.017 * loudScale, -0.2)
      const answerHit = s > 0 && barInUnit % 2 === 1 && s >= 10
      let notes = answerHit && voiced.length > 3 ? voiced.slice(1) : voiced
      if (solo && b.lead === keysVoice && notes.length > 3) notes = notes.slice(0, 3)
      const arp = isGuitarKeys && s === 0 && !final && (density === 0 || ringOut)
      const upStrum = isArchtop && s > 0 && n < 4 && barInUnit % 2 === 1
      const ordered = upStrum ? notes.slice().reverse() : notes
      const gap = isNylon ? 0.028 : isArchtop ? 0.024 : isPianet ? 0.014 : 0.009
      for (const [j, key] of ordered.entries()) {
        const h = hand[j % hand.length]
        const v = keysGain * (s === 0 ? 1 : 0.74) * (j === ordered.length - 1 ? 1.08 : 0.95)
        const noteAt = arp ? time + j * step * 0.55 + h.offset : time + gap * j + h.offset
        const holdFactor = isPianet ? Math.min(1.02, 0.96 * h.hold) : Math.min(0.98, 0.9 * h.hold)
        const noteLen = arp ? step * Math.max(4, n - j * 0.6) : step * n * holdFactor
        const rel = ringOut
          ? isPianet
            ? 0.48
            : 0.42
          : isPianet
            ? n < 3
              ? 0.18
              : 0.36
            : isNylon
              ? n > 3
                ? 0.3
                : 0.18
              : isArchtop
                ? n > 3
                  ? 0.24
                  : 0.13
                : 0.24
        play(
          music,
          keysVoice,
          noteAt,
          key,
          noteLen,
          v * h.dynamic,
          isGuitarKeys ? 0.06 + (j - 1) * 0.14 : (j - 1.5) * 0.18,
          !isGuitarKeys && energy >= 3 && s === 0 && j === ordered.length - 1 && barInUnit % 2 === 0 ? 1 : 0,
          rel,
          0,
          0,
          2,
        )
      }
    }
    // Intros, outros and drumless interludes always rest on a sustained bed:
    // the pad if the song has one, otherwise the synth holding two chord tones.
    const bedUnit = b.role === 'i' || b.role === 'o' || (b.role === 'x' && energy === 0)
    // Optional pad: under every unit but solos, soft at low energy, never in light mode.
    if (palette.pad && audible && !mix.chords && !quality.light && !final && (!solo || bedUnit)) {
      // Quiet units hold just the outer two of the upper voices.
      const padLevel = [0.026, 0.024, 0.028, 0.04, 0.06][energy] * loudScale
      for (let j = 1; j < chord.length; j++) {
        if (energy <= 1 && j === 2 && chord.length > 3) continue
        lofiPad(music, j * 0.013, chord[j], step * 13.9, padLevel, (j - 2) * 0.3)
      }
    }
    // Optional second chord instrument (comp): joins from energy 3 with a complementary rhythm.
    if (palette.comp && !quality.light && !final && !solo && energy >= 3) {
      const compVoice = palette.comp
      const [cLow, cHigh] = lofiRanges[compVoice] ?? [50, 76]
      const compNotes = chord.slice(chord.length > 3 ? 1 : 0).map((n) => fitNote(n, cLow, cHigh))
      const isHarp = compVoice === 'harp'
      const guitarLike = compVoice === 'guitar' || compVoice === 'archtop' || compVoice === 'nylon'
      const compGain = (energy >= 4 ? 0.165 : 0.14) * loudScale
      if (isHarp || (guitarLike && density <= 1)) {
        const arpSteps = compArps[groove]
        for (const [j, s] of arpSteps.entries()) {
          if (kitPause && s >= 12) continue
          const note = compNotes[j % compNotes.length]
          play(
            music,
            compVoice,
            tOf(s) + drift,
            note,
            step * (isHarp ? 4.4 - j * 0.25 : 3.6 - j * 0.3),
            compGain * (isHarp ? 1.18 : 1.15),
            isHarp ? 0.28 + (j - 1.5) * 0.06 : 0.35,
            0,
            isHarp ? 0.4 : 0.24,
            0,
            0,
            1,
          )
        }
      } else {
        const stabs = compStabs[groove]
        for (const s of stabs) {
          if (kitPause && s >= 12) continue
          const at = tOf(s) + drift * 0.8
          for (const [j, note] of compNotes.entries()) {
            play(
              music,
              compVoice,
              at + j * (guitarLike ? 0.01 : 0.005),
              note,
              step * 1.5,
              compGain * (j === compNotes.length - 1 ? 1.05 : 0.9),
              0.34,
              energy >= 4 && j === compNotes.length - 1 ? 1 : 0,
              guitarLike ? 0.1 : 0.14,
              0,
              0,
              1,
            )
          }
        }
      }
    }

    // 4. Lead (bar.lead), the synth, and optional counter voice (palette.second).
    part('lead')
    const voice = b.lead
    const reed = voice === 'tenor'
    const mutedHorn = voice === 'harmon'
    const wind = reed || mutedHorn
    const colour = palette.synthTone
    const synthOn = palette.synth && audible && !mix.lead && !quality.light && !final
    const melodic = b.role === 'A' || b.role === 'B' || b.role === 'C' || b.role === 'D'
    // The synth shadows every lead note of the themes, louder in hooks, and
    // leaves a solo or wind lead to itself (horns already sustain with scoop
    // and vibrato, where a fixed-pitch oscillator muddies their timbre).
    const shadowActive = palette.synth && melodic && !final && !solo && !wind && !mix.lead && !quality.light
    const shadowLevel = b.hook ? (energy >= 4 ? 0.1 : energy === 3 ? 0.072 : 0.052) : 0.05
    const leadScale = [1.38, 1.15, 1.0, 1.04, 1.08][energy] * loudScale * (solo ? 1.12 : 1)
    if (synthOn && bedUnit && !palette.pad) {
      const third = (b.home + b.third) % 12,
        seventh = b.tones.length > 3 ? b.tones[3] : b.tones[2]
      for (const [j, pc] of [third, seventh].entries()) {
        const level = 0.05 * loudScale * (j ? 0.9 : 1)
        synth(
          music,
          0.02 + j * 0.017,
          fitNote(pc + 60, 57, 68),
          step * 15.4,
          level,
          j ? 0.3 : -0.3,
          colour && 1,
        )
      }
    }
    // Wherever the lead rests for two beats or more, the synth walks through
    // the chord in dotted eighths, a little softer under a playing tune.
    if (synthOn) {
      const gaps: number[][] = []
      let from = 0
      for (const [start, , n] of b.phrase) {
        if (start - from >= 8) gaps.push([from, start])
        from = Math.max(from, start + n)
      }
      if (16 - from >= 8) gaps.push([from, 16])
      const walk = walks[groove]
      const under = (b.role === 'x' ? 1 : 0.8) * (solo ? 0.78 : 1)
      for (const [k, s] of [0, 3, 6, 8, 11, 14].entries()) {
        if ((kitPause && s >= 12) || !gaps.some(([start, end]) => s >= start && s + 2 <= end)) continue
        const key = fitNote(chord[walk[(k + barInUnit * 2) % 6] % chord.length] + 12, 60, 77)
        synth(front, tOf(s) + drift, key, step * 2.6, (k ? 0.062 : 0.074) * loudScale * under, 0.24, colour)
      }
    }
    const voiceAmp = reed
      ? 0.34
      : mutedHorn
        ? 0.37
        : voice === 'vibes'
          ? 0.345
          : voice === 'nylon' || voice === 'harp'
            ? 0.385
            : voice === 'parlor'
              ? 0.405
              : 0.415
    const leadPan = solo ? -0.04 : -0.112
    const shadowBalance = shadowActive ? (!b.hook ? 0.85 : energy >= 4 ? 0.9 : 0.78) : 1
    const counter =
      b.counter && palette.second && !quality.light && !final
        ? (() => {
            const sec = palette.second
            const [sLow, sHigh] = lofiRanges[sec] ?? [52, 79]
            const secReed = sec === 'tenor',
              secHarmon = sec === 'harmon'
            return {
              sec,
              sLow,
              sHigh,
              wind: secReed || secHarmon,
              amp: secReed ? 0.24 : secHarmon ? 0.26 : sec === 'vibes' ? 0.3 : sec === 'harp' ? 0.34 : 0.35,
              rel: sec === 'vibes' ? 0.48 : sec === 'harp' ? 0.42 : sec === 'nylon' ? 0.24 : 0.18,
              windLead: secReed ? 0.02 : secHarmon ? 0.014 : 0,
            }
          })()
        : undefined
    const doubling = !!counter && !!b.hook && !!b.lastOccurrence && energy >= 3
    for (const [k, [s, key, n]] of b.phrase.entries()) {
      if (kitPause && s >= 12) continue
      const a = feel.accents[k]
      const at = tOf(s) + drift * 0.85 + a.start + r(-0.003, 0.003)
      const length = n * step * a.gate
      const v = (n <= 1 ? 0.8 : 1) * a.dynamic * leadScale
      const attack = at - (reed ? 0.023 : mutedHorn ? 0.015 : 0)
      if (a.grace) {
        play(
          front,
          voice,
          attack - 0.054,
          key - 1,
          0.042,
          v * (wind ? 0.08 : 0.112) * shadowBalance,
          leadPan,
          0,
          0.028,
          0,
          0,
          1,
        )
      }
      const off = a.legato
        ? wind
          ? 0.034
          : 0.064
        : voice === 'vibes'
          ? 0.58
          : voice === 'harp'
            ? 0.42
            : voice === 'nylon'
              ? 0.24
              : 0.172
      const layer = reed
        ? 0
        : mutedHorn
          ? a.dynamic > 1.16 && loud === 2 && energy >= 4 && n >= 2
            ? 1
            : 0
          : (a.dynamic > 1.14 || (loud === 2 && energy >= 4)) && n > 1
            ? 1
            : 0
      play(
        front,
        voice,
        attack,
        key,
        length,
        v * voiceAmp * 0.94 * shadowBalance,
        leadPan,
        layer,
        off,
        wind
          ? a.scoop
            ? reed
              ? 0.65
              : 0.52
            : reed
              ? 0.17
              : 0.12
          : (voice === 'guitar' || voice === 'archtop' || voice === 'nylon') && a.scoop
            ? voice === 'nylon'
              ? 0.32
              : 0.45
            : 0,
        0,
        1,
      )
      if (shadowActive && audible) {
        synth(
          front,
          at + 0.008,
          fitNote(key, 48, 80),
          Math.max(length, step * 1.5),
          v * shadowLevel,
          0.16,
          colour,
        )
      }
      // Counter doubling: on the last occurrence of the hook, palette.second quietly
      // doubles sustained melody notes a diatonic third or an octave away.
      if (doubling && (n >= 2 || k === 0)) {
        const { sec, sLow, sHigh, wind: secWind, amp: secAmp, rel, windLead } = counter!
        let harm: number | undefined
        for (const diff of [-3, -4]) {
          if (
            b.tones.includes((((key + diff) % 12) + 12) % 12) &&
            key + diff >= sLow &&
            key + diff <= sHigh
          ) {
            harm = key + diff
            break
          }
        }
        if (harm === undefined) {
          if (key - 12 >= sLow && key - 12 <= sHigh) harm = key - 12
          else if (key + 12 >= sLow && key + 12 <= sHigh) harm = key + 12
          else harm = fitNote(key - 3, sLow, sHigh)
        }
        play(
          front,
          sec,
          at + 0.016 - windLead,
          harm,
          length * 0.94,
          v * secAmp * 0.46,
          0.26,
          0,
          rel,
          secWind ? 0.15 : 0,
          0,
          1,
        )
      }
    }
    // Counter response: on other counter bars, palette.second answers in the gaps of the phrase.
    if (counter && !kitPause && energy >= 1 && !doubling && barInUnit % 2 === 1) {
      const nextBar = bars[bar + 1]
      if (nextBar) {
        const last = b.phrase.at(-1)
        const rest = last ? Math.ceil(last[0] + last[2]) : 5
        if (rest <= 11) {
          const { sec, sLow, sHigh, wind: secWind, amp: secAmp, rel, windLead } = counter
          const start = Math.max(rest + 1, 10)
          const target = nextBar.phrase[0]?.[1] ?? nextBar.chord.at(-1)! + 7
          const tones: number[] = []
          for (let n = sLow; n <= sHigh; n++) if (b.tones.includes(n % 12)) tones.push(n)
          if (tones.length) {
            tones.sort((a, z) => Math.abs(a - target) - Math.abs(z - target))
            const endNote = tones[0]
            const approach = tones.find((x) => x !== endNote && Math.abs(x - endNote) <= 5)
            const pair = start <= 12 && approach !== undefined
            const respGain = secAmp * 0.54 * loudScale * [0.76, 0.84, 0.92, 0.98, 1.04][energy]
            if (pair) {
              play(
                front,
                sec,
                tOf(start) + drift - windLead,
                approach,
                step * 1.5,
                respGain * 0.82,
                0.3,
                0,
                rel,
                0,
                0,
                1,
              )
            }
            play(
              front,
              sec,
              tOf(pair ? start + 2 : start) + drift - windLead,
              endNote,
              step * 1.9,
              respGain,
              0.26,
              0,
              rel,
              secWind ? 0.2 : 0,
              0,
              1,
            )
          }
        }
      }
    }
  }
  function arrange(mix: BandMix = {}) {
    if (lofi) return arrangeLofi(mix)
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
    const tOf = (s: number) => step * (s + (s % 2 === 1 ? (club ? 0.032 + 0.055 * swing : 0.038) : 0))
    beginBar(bar, mix, kit, tOf)
    const drift = vapor ? 0.012 : 0.003
    const hit = (name: Voice, at: number, v: number, pan = 0, detune = 0, len = 1.6, layer = 0) =>
      play(kit, name, at, 0, len, v, pan, layer, 0.06, 0, detune)
    if (club && final) {
      // Two beats of the outgoing kit, then hand the downbeat to the new song.
      if (originalKit) bassDrum(kit, 0, 0.326, true)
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
      const at = Math.max(-0.052, step * (club ? s * 0.62 + grid * 0.38 : s))
      const force = Math.min(1, velocity / 103)
      const snare = key === 'snare' || key === 'stick'
      const intensity = stripped ? 0.72 : peak ? 1 : 0.93
      if (key === 'kick') {
        if (club || velocity < 19 || grid % 2 !== 0) continue
        const v = (0.44 + 0.56 * force) * intensity
        hit('kick', at, v * 0.53, 0, -5, 0.32, 1)
        if (originalKit) bassDrum(kit, at, v * 0.27, false)
      } else if (snare) {
        if (vapor && velocity < 48) continue
        const delay = vapor ? 0.018 : 0.003
        const v = force ** 1.25 * intensity
        hit(
          key,
          at + delay,
          (club ? 0.225 : 0.294) * v,
          -0.07,
          club ? 0.9 : -4.1,
          club ? 0.13 : 0.44,
          velocity >= 80 ? 1 : 0,
        )
        if (vapor && velocity > 54) snareClap(at + delay + 0.01, 0.38 * v, true)
      } else {
        if ((early && club) || (vapor && grid % 2) || key === 'crash') continue
        const v = (0.2 + 0.8 * force) * intensity
        const pan = key === 'ride' ? 0.36 : key === 'tom' ? -0.32 : 0.18
        const gain = key === 'tom' || key === 'floor' ? 0.2 : club ? 0.075 : 0.074
        hit(key, at + (club ? 0 : 0.006), gain * v, pan, club ? 0.4 : -5, key === 'open' ? 0.27 : 0.49)
      }
    }
    if (down) hit('crash', 0, club ? 0.083 : 0.064, -0.21, vapor ? -6 : -1, 2.4)
    if (club && peak)
      for (const s of [3, 6, 9, 15]) hit('conga', tOf(s), s === 6 ? 0.101 : 0.062, -0.36, s % 2 ? -1 : 2, 0.2)
    // The electric bass returns to the same riff. Only the pickup at the end of
    // a phrase walks into the next root. Keep the low octave clear of the kick.
    part('bass')
    if (!dropOut || final) {
      let hits = club
        ? funkLines[groove]
        : [
            [0, 7, 0],
            [8, 5, 0],
            [14, 1.3, 7],
          ]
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
        const at = tOf(s) + r(-0.003, 0.003) + drift * 0.44 + feel.shift(s, 0)
        const len = final ? step * 9 : n * step * (club ? 0.86 : 1)
        const amp = (s === 0 ? 1 : jump === 0 ? 0.85 : 0.78) * (stripped ? 0.74 : 1) * feel.gain(s)
        play(
          bottom,
          'bass',
          at,
          pitch,
          len,
          (club ? 0.63 : 0.41) * amp,
          0,
          club && s % 2 ? 1 : 0,
          club ? 0.031 : 0.138,
          pickup ? 0.39 : club && jump ? 0.22 : 0,
          0,
          vapor ? 3 : 0,
        )
        if (audible && !mix.bass)
          tone(bottom, at, pitch, len, amp * (club ? 0.128 : 0.113), club ? 'pluck' : 'sub')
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
          : [
              [0, 13],
              [14, 1.4],
            ]
    for (const [s, n] of chords) {
      if ((cut && s >= 11) || (vapor && s === 14 && index % 2 === 0)) continue
      const time = tOf(s) + drift * 0.72 + feel.shift(s, 1) + r(-0.003, 0.003)
      const hand = feel.hand(s)
      const answerNote = s > 0 && index % 2 === 1
      const attackKeys = answerNote && s >= 10 ? chord.slice(1) : chord
      const gap = club ? 0.004 : 0.018
      for (const [j, key] of attackKeys.entries()) {
        const v = (club ? 0.154 : 0.184) * (s === 0 || (club && s === 2) ? 1 : 0.74) * (j === 3 ? 1.12 : 0.94)
        play(
          music,
          main,
          time + (vapor ? 0.67 : 0.25) * gap * j + hand[j].offset,
          key,
          step * n * Math.min(0.98, 0.89 * hand[j].hold),
          v * hand[j].dynamic,
          (j - 1.75) * 0.18,
          club ? 1 : 0,
          club ? 0.038 : 0.42,
          0,
          0,
          vapor ? 5 : 0,
        )
        if (audible && !mix.chords && vapor && s === 0 && (!quality.light || j === 0 || j === 3))
          tone(music, j * 0.013, key, step * 13.9, quality.light ? 0.046 : 0.038, 'pad', (j - 1.5) * 0.24)
        if (peak && club && s === 7) play(music, 'clav', time, key, step * 0.75, 0.034, -0.27, 1, 0.075)
      }
    }
    if ((b.name === 'bridge' || b.name === 'break') && vapor && !final) {
      for (const [j, key] of chord.entries()) {
        const at = tOf([0, 3, 6, 10][j]) + drift
        play(
          music,
          'pianet',
          at,
          key + (key < 59 ? 12 : 0),
          step * (5 - j * 0.6),
          0.195,
          0.35,
          0,
          0.26,
          0,
          0,
          5,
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
      const length = n * step * (club ? 0.79 : 0.975) * a.gate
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
        const amp = reed ? 0.234 : name === 'vibes' ? 0.296 : club ? 0.416 : 0.338
        const off = a.legato ? (reed ? 0.034 : 0.064) : club ? 0.061 : name === 'vibes' ? 0.58 : 0.35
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
          vapor ? 4 : 0,
        )
      }
      if (club && (name === 'clav' || peak))
        play(music, 'clav', at, key, length, v * (name === 'clav' ? 0.136 : 0.061), -0.13, 1, 0.083)
      if (vapor && !a.legato)
        play(music, 'wurli', at + 0.035, key, length, v * 0.136, 0.27, 1, 0.32, 0, -0.055, 5)
    }
  }
  for (; bar < first; bar++) arrange()
  return function nextBar(settings?: BandMix) {
    const b = bars[bar]
    arrange(settings)
    const audio = mix(buses, b.frames, b, bar)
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
function consoleMix(
  song: ProducedScore,
  quality: Quality,
  cursor: number,
  energies: number[],
  walls?: [number, number][],
) {
  const { meta, side, hue } = song
  const lofi = side === 0,
    vapor = side === 1,
    club = side === 2
  const air = room(vapor, lofi)
  const vinyl = dice(meta.seed ^ 0xb00b)
  const tapeL = new Float32Array(2048),
    tapeR = new Float32Array(2048)
  const beat = ((SR * 60) / meta.tempo) * (song.stretch || 1)
  const length = Math.round(beat * (club ? 0.375 : 0.75))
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
    cut = 0.15,
    thump = 0,
    squeeze = 0,
    wall = -1
  // The Lo-fi wall: two one-pole low-passes on the kit and bass buses that
  // sweep between about 600 Hz (muffled, 3 dB down) and fully open. It works
  // on the bar's samples in place, before the desk mixes them.
  const muffle = new Float64Array(8)
  function behindWall(buses: Float32Array[], frames: number, from: number, to: number) {
    if (wall === 0) for (let j = 0; j < 4; j++) muffle[2 * j] = muffle[2 * j + 1] = buses[j][0]
    let pass = 0,
      blend = 0,
      level = 1
    for (let i = 0; i < frames && (wall > 0 || from > 0 || to > 0); i++) {
      const goal = from + ((to - from) * i) / frames
      wall += 0.002 * (goal - wall)
      if (goal === 0 && wall < 0.0001) wall = 0
      if (i % 32 === 0) {
        pass = 1 - Math.exp((-2 * Math.PI * 600 * 2 ** (5 * (1 - wall))) / SR)
        blend = Math.min(1, 4 * wall)
        level = 1 - 0.29 * wall
      }
      for (let j = 0; j < 4; j++) {
        const x = buses[j][i]
        const a = (muffle[2 * j] += pass * (x - muffle[2 * j]))
        const y = (muffle[2 * j + 1] += pass * (a - muffle[2 * j + 1]))
        buses[j][i] = x + blend * (level * y - x)
      }
    }
  }
  // The Lo-fi desk takes the boxy middle out of the keys with one peaking
  // filter, a wide dip around 500 Hz.
  const dip = 10 ** (-5 / 40),
    turn = (2 * Math.PI * 500) / SR,
    slope = Math.sin(turn) / 1.8
  const scoop = [1 + slope * dip, -2 * Math.cos(turn), 1 - slope * dip, 1 - slope / dip].map(
    (x) => x / (1 + slope / dip),
  )
  const keys = new Float64Array(8)
  function hollow(x: number, at: number) {
    const y =
      scoop[0] * x +
      scoop[1] * keys[at] +
      scoop[2] * keys[at + 1] -
      scoop[1] * keys[at + 2] -
      scoop[3] * keys[at + 3]
    keys[at + 1] = keys[at]
    keys[at] = x
    keys[at + 3] = keys[at + 2]
    keys[at + 2] = y
    return y
  }
  const send = lofi ? 0.113 : vapor ? 0.34 : 0.145
  const drive = lofi ? 1.56 : vapor ? 1.23 : 1.28
  const rate = (vapor ? 0.27 : 0.49) + hue * 0.12
  const trim = [1.055, 1.211, 0.903][side]
  const pumping = Float32Array.from({ length: 2049 }, (_, i) => {
    const phase = i / 2048
    const rise = Math.max(0, (phase - 0.977) / 0.023)
    return Math.max(Math.exp(-phase * (club ? 7 : 4)), rise * rise * (3 - 2 * rise))
  })
  return (
    [[dl, dr], [bl, br], [ml, mr], lead]: Stereo[],
    frames: number,
    b: ProducedBar,
    barIndex: number,
  ): Stereo => {
    // Give each broadcast bar its own crackle pattern, so late arrivals
    // get the same noise without running the earlier per-sample draws.
    const random = song.stretch ? dice(meta.seed ^ 0xb00b ^ cursor).random : vinyl.random
    const left = new Float32Array(frames),
      right = new Float32Array(frames)
    const energy = lofi ? (energies[barIndex] ?? 2) : 2
    const half = b.name === 'break' || (b.name === 'outro' && b.index >= 4)
    const filter = lofi ? 0.53 + hue * 0.13 : vapor ? 0.55 : 0.88
    const target = lofi
      ? Math.min(0.9, filter * [0.42, 0.58, 0.77, 0.98, 1.28][energy])
      : filter * (half ? 0.41 : b.name === 'intro' && b.index < 4 ? 0.81 : 1)
    const [from, to] = walls?.[barIndex] ?? [0, 0]
    if (wall < 0) wall = from
    if (wall > 0 || from > 0 || to > 0) behindWall([dl, dr, bl, br], frames, from, to)
    // Behind the wall the record's crackle comes up by about 3 dB.
    const dust = 0.062 * (1 + 0.41 * from),
      dusting = (0.062 * 0.41 * (to - from)) / frames
    for (let i = 0; i < frames; i++, cursor++) {
      const k = cursor / SR
      let under = 1
      let pump: number
      if (lofi) {
        // The band leans back a little each time the kick lands, and the
        // bass gets out of its way.
        thump += 0.02 * ((dl[i] + dr[i]) * 0.5 - thump)
        const weight = Math.abs(thump)
        squeeze += (weight > squeeze ? 0.05 : 0.00025) * (weight - squeeze)
        pump = 1 - Math.min(0.2, squeeze * 0.6)
        under = 1 - Math.min(0.42, squeeze * 1.5)
      } else {
        const age = cursor - SR * attackOffset
        const phase = age / beat - Math.floor(age / beat)
        // Ease the gain toward the kick over a few milliseconds. A step
        // discontinuity here would click even if the beat had no transient.
        const duck = pumping[(phase * 2048) | 0]
        pump = 1 - duck * (club ? (b.name === 'break' && b.index < 4 ? 0.08 : 0.59) : 0.14)
      }
      const wow = wave(k * cycle * rate)
      const slip = club
        ? 0
        : 160 + (vapor ? 49 : 29) * wow + 4 * wave(k * cycle * 3.4) + 1.08 * wave(k * cycle * 8.15)
      const motion = club
        ? 1
        : vapor
          ? 0.98 + 0.063 * wave(k * cycle * 1.98)
          : 0.987 + 0.053 * wave(k * cycle * 3.23)
      tapeL[h] = lofi ? hollow(ml[i], 0) + lead[0][i] : ml[i]
      tapeR[h] = lofi ? hollow(mr[i], 4) + lead[1][i] : mr[i]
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
      const echo = lofi ? (energy <= 1 ? 1.25 : energy === 2 ? 1.08 : 1) : half ? 1.24 : 1
      // Fade a slice out on beats three and four before a change. The delay
      // return survives the cut. Lift the filter through a club build.
      if (!lofi && b.index === 7 && (b.name === 'build' || b.name === 'bridge' || b.name === 'groove')) {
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
        if (lofi && random() < 0.00021) click = (dust + dusting * i) * (random() - 0.5)
        click *= 0.81
        noise += 0.29 * ((lofi ? 0.011 : 0.005) * n - noise)
      }
      const l = dl[i] + (bl[i] * under + L + echo * dR) * pump + click + noise
      const r = dr[i] + (br[i] * under + R + echo * dL) * pump + click * 0.68 + noise
      loL += cut * (l - loL)
      loR += cut * (r - loR)
      left[i] = Math.tanh(loL * drive) * 0.82
      right[i] = Math.tanh(loR * drive) * 0.82
    }
    air(left, right, frames, trim)
    return [left, right]
  }
}
