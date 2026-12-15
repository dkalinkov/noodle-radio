import type { BandMix } from '../../shared/band.js'
import { playBeat } from './beat.js'
import type { Voice, Instruments, Quality, Song, Stereo } from '../score.js'
import { attackOffset, SR } from '../../shared/stations.js'
import { dice } from '../../shared/song.js'
import { answer, bandClock } from './ensemble.js'
import { produce } from './production.js'
import { room } from '../mixing/room.js'
import { carry } from '../mixing/carry.js'
import { instruments } from '../instruments/acoustic.js'
import { cues, dustTakes, extraTakes } from '../instruments/samples.js'

// Lo-fi darkens these voices further, so their top notes never squeak.
const lofiTops: Partial<Record<Voice, number>> = {
  guitar: 0.42,
  archtop: 0.34,
  nylon: 0.52,
  harmon: 0.18,
  harp: 0.48,
  vibes: 0.52,
  wurli: 0.62,
  pianet: 0.62,
}
const levels: Partial<Record<Voice, number>> = {
  parlor: 1.3,
  archtop: 1.04,
  nylon: 1.06,
  harmon: 1.54,
  harp: 1.32,
  thump: 1.35,
  crack: 1.18,
  knock: 1.25,
  bass: 0.825,
  upright: 0.873,
  guitar: 1.04,
  piano: 1.04,
  tenor: 1.24,
  kick: 1.1,
  snare: 1.26,
  stick: 1.31,
  brush: 1.49,
  swish: 1.27,
  foot: 1.28,
  hat: 1.43,
  open: 1.32,
  up: 1.46,
  down: 1.46,
  ride: 1.35,
  crash: 1.15,
}
// One renderer per song. The recorder and the browser use the same path.
export function perform(
  song: Song,
  bank: Instruments,
  quality: Quality,
  first = 0,
): (mix?: BandMix) => Stereo {
  // On a live join, advance the band's choices (including alternate takes
  // and touch) without mixing audio that predates the warm-up bar.
  let silent = first > 0
  const { meta } = song
  const { channel, groove } = meta
  const rng = dice(meta.seed ^ 0x6a09e667).random
  const pop = channel === 0,
    funk = channel === 1,
    jazz = channel === 2,
    lofi = channel === 3
  const r = (low: number, high: number) => low + (high - low) * rng(),
    pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)]
  const air = room(jazz)
  const clock = bandClock(song)
  const embellish = dice(meta.seed ^ 0x86bdd1).random
  const roundRobin: Record<string, number> = {}
  function alternate(name: string, frequency: number) {
    const count = (roundRobin[name] = (roundRobin[name] || 0) + 1)
    return count % frequency === 0
  }
  const sync = (samples: Instruments['notes']) => {
    const mark = samples instanceof Int16Array ? 13107 : 0.4
    const i = samples.subarray(0, 3800).findIndex((x) => x > mark)
    if (i < 0 || Math.abs(i - 1616) > 1400) throw Error('Missing sample bank sync mark')
    return i - 1616
  }
  const takeOffset = sync(bank.touch)
  const mainOffset = sync(bank.notes),
    keysOffset = bank.keys ? sync(bank.keys) : 0,
    dustOffset = sync(bank.dust)
  // A substituted voice has its own takes, tuning and resonator noise. The
  // original player still advances silently, just as on a late live join.
  function player(seed: number, random: () => number) {
    const vary = (low: number, high: number) => low + (high - low) * random()
    return { random, vary, model: instruments(seed, quality), history: {} as Record<string, number[]> }
  }
  const original = player(meta.seed, rng)
  let custom: ReturnType<typeof player> | undefined
  let mix: BandMix = {}
  let part: keyof BandMix = 'drums'
  let left: Float32Array<ArrayBuffer>,
    right: Float32Array<ArrayBuffer>,
    bar = 0
  // Retrieve an actual take, choosing a neighbouring key and a softer or firmer touch.
  function take({ random, history }: typeof original, name: keyof typeof cues, note: number, layer: number) {
    const options = cues[name]
    let best = Infinity,
      result = options[0]
    for (const sample of options) {
      const cost =
        Math.abs(note - sample[2]) +
        1.6 * Math.abs(sample[3] - layer) +
        (history[name] === sample ? 0.25 : 0) +
        random() * 0.12
      if (cost < best) {
        best = cost
        result = sample
      }
    }
    history[name] = result
    return result
  }
  function play(
    name: Voice,
    at: number,
    pitch: number,
    length: number,
    level: number,
    pan: number,
    layer = 0,
    release = 0.14,
    bend = 0,
    detune = 0,
    shift = 0,
  ) {
    if (name === 'hat' && alternate('hat', 3)) name = 'closed'
    else if (name === 'snare' && alternate('snare', 4) && layer <= 1) {
      // A quiet second hit makes the wires react to an accent.
      play('rim', at + 0.003, 0, 0.24, level * 0.235, pan - 0.06, layer, 0.06, 0, detune)
    } else if (name === 'upright' && layer === 0 && alternate('upright', 3)) name = 'plucked'
    else if (name === 'tenor' && length > 0.56 && pitch < 78 && alternate('tenor', 2)) name = 'reed'
    else if (name === 'piano' && length > 0.21 && level > 0.145 && embellish() < 0.56)
      play('damper', at + length + 0.016, pitch, 0.31, level * 0.062, pan, 0, 0.13)
    else if (name === 'guitar' && (bar > 0 || at > 0.09) && length > 0.14 && embellish() < 0.17)
      play('shift', at - 0.064, 0, 0.109, 0.019, pan, 0, 0.027, 0, -1.7)
    const choice = mix[part]
    sample(
      original,
      silent || !!choice,
      name,
      at,
      pitch,
      length,
      level,
      pan,
      layer,
      release,
      bend,
      detune,
      shift,
    )
    if (!silent && choice && typeof choice === 'string' && choice !== 'off' && pitch && name !== 'damper') {
      const voice =
        choice === 'tenor' && name === 'reed'
          ? 'reed'
          : choice === 'upright' && name === 'plucked'
            ? 'plucked'
            : choice
      const gain =
        voice === name ? 1 : choice === 'clav' ? 0.52 : choice === 'tenor' ? 0.79 : name === 'clav' ? 1.65 : 1
      const note = choice === 'tenor' && pitch > 76 ? pitch - 12 : pitch
      sample(custom!, false, voice, at, note, length, level * gain, pan, layer, release, bend)
    }
  }

  function sample(
    source: typeof original,
    muted: boolean,
    name: Voice,
    at: number,
    pitch: number,
    length: number,
    level: number,
    pan: number,
    layer: number,
    release: number,
    bend = 0,
    detune = 0,
    shift = 0,
  ) {
    const start = Math.max(0, Math.round((at + attackOffset) * SR))
    if (pitch)
      source.model(
        left,
        right,
        name,
        start,
        pitch,
        length,
        release,
        lofi && name === 'vibes' ? level * 0.45 : level,
        pan,
        layer,
        detune,
        muted,
      )
    if (name === 'clav') return
    const electric = name === 'wurli' || name === 'pianet'
    const extra = extraTakes.includes(name),
      dusty = dustTakes.includes(name)
    const samples = dusty ? bank.dust : extra ? bank.touch : electric ? bank.keys : bank.notes,
      align = dusty ? dustOffset : extra ? takeOffset : electric ? keysOffset : mainOffset
    const note = pitch
    const [offset, size, root, , cents, gain] = take(source, name, note + shift, layer)
    const { vary } = source
    const speed = 2 ** ((note - root - cents + detune + vary(-0.013, 0.013)) / 12)
    const amp =
      (samples instanceof Int16Array ? level / 32768 : level) *
      gain *
      vary(0.937, 1.052) *
      (levels[name] || 1)
    const L = amp * Math.sqrt(1 - pan),
      R = amp * Math.sqrt(1 + pan)
    const tail = length * SR
    const stop = Math.min(left.length - start, Math.ceil(tail + release * SR)),
      end = offset + align + size - 2
    const horn = name === 'tenor' || name === 'reed',
      mutedHorn = name === 'harmon',
      wind = horn || mutedHorn,
      swish = name === 'swish'
    const attack = (wind ? 0.016 : swish ? 0.108 : 0.00045) * SR
    const filt = horn
      ? 0.49
      : lofi && name in lofiTops
        ? lofiTops[name]!
        : name === 'guitar'
          ? 0.53
          : name === 'piano'
            ? layer
              ? 0.77
              : 0.61
            : name === 'parlor'
              ? layer
                ? 0.58
                : 0.52
              : name === 'bass'
                ? 0.35
                : name === 'upright'
                  ? 0.54
                  : 0.91
    const fall = 1 / Math.max(1, release * SR),
      vibrato = (vary(4.7, 5.55) * Math.PI * 2) / SR
    if (muted) return
    let src = offset + align,
      low = 0
    for (let i = 0; i < stop && src < end; i++) {
      const ii = src | 0
      low += filt * (samples[ii] + (src - ii) * (samples[ii + 1] - samples[ii]) - low)
      let env = Math.min(1, i / attack)
      if (i > tail) {
        const k = 1 - (i - tail) * fall
        env *= k * k * (3 - 2 * k)
      }
      let step = speed
      if (wind) {
        const t = i / SR
        const amount = Math.max(0, Math.min(1, (t - 0.23) * 3.2))
        env *= (0.87 + 0.13 * Math.min(1, t * 6)) * (1 - 0.2 * Math.min(1, i / tail) ** 2)
        step =
          speed *
          (1 +
            (name === 'reed' ? 0.00052 : mutedHorn ? 0.0022 : 0.0039) * amount * Math.sin(i * vibrato) -
            bend * 0.055 * Math.max(0, 1 - t * 10) ** 2)
      } else if (bend && i < SR * 0.055) step = speed * (1 - 0.056 * bend * (1 - i / (SR * 0.055)) ** 2)
      const v = low * env
      left[start + i] += L * v
      right[start + i] += R * v
      src += step
    }
  }
  function startBar(index: number, settings: BandMix, kit: Stereo, time: (s: number) => number) {
    bar = index
    silent = index < first
    part = 'drums'
    mix = settings
    if (silent || !(mix.lead || mix.chords || mix.bass || mix.drums)) return
    const seed = meta.seed ^ Math.imul(index + 1, 0x7d07c9)
    custom = player(seed, dice(seed).random)
    if (mix.drums && mix.drums !== 'off') {
      ;[left, right] = kit
      const current = song.bars[index]
      const end = current.final ? (current.frames - song.fade) / SR : Infinity
      playBeat(mix.drums, channel, seed, time, (name, at, level, pan, tuning) => {
        if (at + attackOffset >= end) return
        sample(custom!, false, name, at, 0, name === 'hat' ? 0.25 : 0.42, level, pan, 1, 0.06, 0, tuning)
      })
    }
  }
  if ('side' in song) {
    return produce(
      song,
      quality,
      (stereo, ...args) => {
        ;[left, right] = stereo
        play(...args)
      },
      first,
      startBar,
      (next) => {
        part = next
      },
      (stereo, at, pitch, length, level, pan, release) => {
        const choice = mix[part]
        if (silent || !choice || typeof choice !== 'string' || choice === 'off') return
        ;[left, right] = stereo
        sample(custom!, false, choice, at, pitch, length, level, pan, 0, release)
      },
    )
  }
  const { bars, feel } = song
  const funkKicks = [
    [0, 3, 6, 10, 14],
    [0, 6, 7, 10],
    [0, 3, 7, 9, 14],
    [0, 5, 8, 11, 14],
  ][groove]
  const popKicks = [
    [0, 6, 10],
    [0, 7, 8, 14],
    [0, 6, 8, 11],
    [0, 3, 8, 10],
  ][groove]
  const comping = (
    funk
      ? [
          [2, 5, 9, 11, 14],
          [2, 6, 9, 14],
          [1, 4, 7, 10, 14],
          [2, 5, 7, 11, 14],
        ]
      : [
          [0, 3, 6, 10],
          [0, 6, 10, 13],
          [0, 3, 7, 10, 14],
          [0, 4, 7, 11, 14],
        ]
  )[groove]
  function arrange(t: number, duration: number, settings: BandMix = {}) {
    const current = bars[bar]
    const feelBar = clock(bar)
    const { root, chord, down, bridge, solo, final, strength, refrain, lead, index: b } = current
    const next = bars[bar + 1]?.root ?? root
    const step = duration / 16,
      opening = bar === 0
    const swing = jazz ? [0, 0.25, 0.49, 0.21] : funk ? [0, 0.178, 0.035, 0.16] : [0, 0.089, 0.02, 0.1]
    function time(s: number) {
      const whole = Math.floor(s),
        frac = s - whole
      return t + step * (s + feel * ((1 - frac) * swing[whole % 4] + frac * swing[(whole + 1) % 4]))
    }
    startBar(bar, settings, [left, right], time)
    const span = (s: number, len: number) => time(s + len) - time(s)
    const push = r(-0.006, 0.005),
      delay = r(0.008, 0.025),
      intensity = strength * (down ? 0.79 : bridge ? 1.03 : 1)
    const hit = (name: Voice, s: number, vol: number, pan = 0, layer = 0, pitch = 0, late = 0, len = 4) => {
      play(
        name,
        time(s) + push + late + r(-0.006, 0.006),
        0,
        len,
        vol * intensity,
        pan,
        layer,
        0.054,
        0,
        pitch + r(-0.22, 0.13),
      )
    }
    // A held tonic, pedal and a last cymbal leave a clean space for the next band.
    if (final) {
      part = 'bass'
      play(jazz ? 'upright' : 'bass', t, root, 1.34, 0.465, 0, 0, 0.33)
      part = 'chords'
      chord.forEach((key, i) =>
        play('piano', t + 0.013 * i, key, duration * 0.87, 0.218, -0.12 + i * 0.07, 0, 0.37),
      )
      play('piano', t + 0.064, root < 35 ? root + 36 : root + 24, duration * 0.77, 0.283, 0.13, 0, 0.44)
      part = 'drums'
      hit(jazz ? 'ride' : 'crash', 0, jazz ? 0.087 : 0.1, 0.34, 0, -0.8)
      hit('kick', 0, jazz ? 0.2 : 0.48)
      return
    }
    if (jazz) {
      // Continuous brush strokes overlap behind accented taps and a light foot on 2 and 4.
      play('swish', t - 0.04, 0, duration - 0.012, 0.028, -0.16, 0, 0.175, 0, r(-0.55, 0.55))
      for (const s of [4, 12]) {
        hit('brush', s, s === 12 ? 0.145 : 0.11, -0.19, s === 12 && rng() < 0.35 ? 1 : 0, 0, 0.024)
        hit('foot', s, 0.065, -0.34, 0, 0, 0.012)
      }
      if (!down && (b !== 7 || solo)) {
        hit('kick', 0, 0.235, 0, 0, -0.8)
        if (rng() < 0.5) hit('kick', 8, 0.145, 0, 0, -0.7)
      }
      if (!down && (b > 0 || bridge)) {
        for (const s of solo || bridge || groove === 1 ? [0, 4, 6, 8, 12, 14] : [0, 6, 8, 12]) {
          if (s % 4 && rng() < 0.27) continue
          hit(
            'ride',
            s,
            s % 4 ? 0.034 : s === 0 ? 0.073 : 0.052,
            0.38,
            s % 8 === 0 && rng() < 0.35 ? 1 : 0,
            -0.43,
            0.004,
          )
        }
      }
      if (b % 2) hit('brush', pick([6, 10, 14]), 0.065, -0.14, 0, 0.3, 0.024)
    } else if (pop) {
      const kicks = down ? [0] : popKicks
      for (const s of kicks) {
        if (s === 14 && b % 2 === 0) continue
        hit('kick', s, s === 0 ? 0.64 : s >= 8 ? 0.5 : 0.355, 0, s === 0 || s === 8 ? 1 : 0, -1.13)
      }
      if (!down && b % 2 && groove !== 1 && rng() < 0.62) hit('kick', 14, 0.28, 0, 0, -1.12)
      for (const s of [4, 12]) {
        if (down && s === 4) continue
        const back = refrain || bridge || (groove === 1 && !down)
        hit(
          back ? 'snare' : 'stick',
          s,
          back ? 0.385 : 0.257,
          -0.13,
          s === 12 && rng() < 0.54 ? 2 : 1,
          back ? -0.94 : -0.15,
          0.019,
        )
        if (rng() < 0.51) hit('snare', s + 3, 0.068, -0.15, 0, -1, 0.014)
      }
      for (let s = 0; s < 16; s += 2) {
        if (down && s % 4) continue
        const open = s === 14 && b % 2 === 1 && rng() < 0.62
        hit(
          open ? 'open' : 'hat',
          s,
          open ? 0.08 : s % 4 ? 0.053 : 0.083,
          -0.36,
          s % 4 ? 0 : 1,
          -0.28,
          -0.006,
          open ? 0.255 : 1,
        )
        if (!down && b % 4 !== 3 && groove !== 3) {
          hit(s % 4 ? 'up' : 'down', s, s % 4 ? 0.033 : 0.046, 0.47, 0, r(-0.62, 0.65), -0.024)
          if (rng() < 0.64) hit(s % 4 ? 'down' : 'up', s + 1, 0.019, 0.47, 0, 0.2, -0.019)
        }
      }
      if (!down && b % 2 && groove !== 1) {
        hit('conga', 10, 0.11, 0.44, 0, -0.2, 0.009)
        hit('low', 14, 0.135, 0.48, 1, -0.3, 0.005)
        if (b % 4 === 3) hit('conga', 15, 0.082, 0.44, 0, 0.14)
      }
    } else {
      const kicks = down ? [0, 7, 10] : b % 4 === 3 ? [0, 6, 9, 10, 15] : funkKicks
      for (const s of kicks)
        hit(
          'kick',
          s,
          s === 0 ? 0.77 : s === 10 ? 0.64 : s % 2 ? 0.39 : 0.51,
          0,
          s === 0 ? 2 : s % 2 ? 0 : 1,
          -1.48,
        )
      for (const s of [4, 12]) {
        hit('snare', s, s === 4 ? 0.43 : 0.47, -0.12, s === 12 || rng() < 0.32 ? 2 : 1, -1.33, 0.021)
        if (rng() < 0.58) hit('snare', s - 1, 0.084, -0.1, 0, -0.48, 0.006)
      }
      if (!down) hit('snare', pick([7, 9, 11]), 0.104, -0.09, 0, -0.8, 0.013)
      for (let s = 0; s < 16; s++) {
        if (s % 2 && (rng() < [0.52, 0.83, 0.4, 0.59][groove] || down)) continue
        const open = (s === 14 && b % 2 === 1) || (s === 6 && rng() < 0.18)
        hit(
          open ? 'open' : 'hat',
          s,
          open ? 0.116 : s % 2 ? 0.035 : s % 4 ? 0.081 : 0.116,
          -0.36,
          s % 4 ? 0 : 1,
          -0.25,
          -0.009,
          open ? 0.21 : 0.46,
        )
      }
    }
    if (!jazz && !down && b === 7) {
      hit('snare', 13, 0.124, -0.14, 0, -1.2, 0.009)
      hit('tom', 14, 0.215, 0.15, 1, -0.4, 0.001)
      hit('floor', 15, 0.29, 0.39, 1, -0.35, 0.007)
    }
    if (!jazz && !b && !down && !opening) hit('crash', 0, 0.082, 0.37, 0, -0.45)

    // Monophonic bass line with passing notes into the next harmony.
    part = 'bass'
    const fit = (n: number) => (n > 46 ? n - 12 : n < 28 ? n + 12 : n)
    const fifth = fit(root + current.fifth),
      oct = root > 34 ? root - 12 : root + 12,
      third = fit(root + current.third)
    const approach = fit(next + (rng() < 0.68 ? -1 : 1))
    const bass = (s: number, n: number, len: number, v: number, slide = 0) => {
      const at = time(s) + push + r(0.002, 0.01) + feelBar.shift(s, 0)
      play(
        jazz ? 'upright' : 'bass',
        at,
        n,
        span(s, len) * r(0.94, 1),
        v * intensity * feelBar.gain(s),
        -0.025,
        v > 0.53 ? 1 : 0,
        jazz ? 0.148 : 0.052,
        slide,
      )
    }
    if (jazz) {
      const walk = !down && (bridge || solo || groove === 1 || b % 4 === 3)
      bass(0, root, walk ? 3.26 : 6.78, 0.53)
      if (walk) bass(4, pick([third, fifth]), 3.23, 0.39)
      bass(8, pick([fifth, fifth, oct]), walk ? 3.24 : 5.2, 0.465)
      if (walk || b % 2) bass(walk ? 12 : 14, approach, walk ? 3.12 : 1.55, 0.39)
    } else if (down) {
      bass(0, root, 7, 0.55)
      bass(8, fifth, pop && b === 0 ? 7.3 : 4, 0.41)
      if (b % 2) bass(14, approach, 1.35, 0.37)
    } else if (pop) {
      const steps = popKicks
      for (const [i, s] of steps.entries()) {
        if (s === 14 && b % 2 === 0) continue
        const n =
          s === 0
            ? root
            : s === 14
              ? approach
              : i === 1
                ? b % 2
                  ? fifth
                  : oct
                : s >= 10 && b % 2
                  ? root
                  : pick([third, fifth])
        const gap = (steps[i + 1] ?? 16) - s
        bass(s, n, Math.min(5.3, gap * 0.79), s === 0 ? 0.58 : i === 1 ? 0.405 : 0.455)
      }
      if (b % 2 && steps.at(-1) !== 14) bass(14, approach, 1.45, 0.37, 0.45)
    } else {
      const steps = b % 4 === 3 ? [0, 6, 9, 10, 15] : funkKicks
      for (const [i, s] of steps.entries()) {
        const n =
          s === 0 || s === 3
            ? root
            : s >= 14
              ? b % 2
                ? approach
                : third
              : s === 6 || s === 7 || s === 5
                ? oct
                : s >= 10
                  ? root
                  : fifth
        const gap = (steps[i + 1] ?? 16) - s
        bass(
          s,
          n,
          Math.min(s === 0 ? 2.54 : 1.75, gap * 0.77),
          s === 0 ? 0.63 : s % 2 ? 0.43 : 0.522,
          n === oct ? 0.62 : 0,
        )
      }
    }
    // Piano voicings spread slightly under the hands. Alternate pick direction on guitar.
    part = 'chords'
    const piano = (s: number, len: number, gain: number, keys = chord, roll = 0.008) => {
      const at = time(s) + delay + r(-0.005, 0.007) + feelBar.shift(s, 1)
      const hand = feelBar.hand(s)
      if (s === 0 && len > 5 && b % 2 === 0) play('pedal', at + step * len, 0, 0.28, 0.015, -0.15)
      keys.forEach((key, i) => {
        const pan = (key - 61) * 0.012 - (jazz ? 0.095 : 0.21)
        play(
          'piano',
          at + hand[i].offset + i * roll * 0.28,
          key,
          span(s, len) * hand[i].hold * 0.91,
          strength * gain * hand[i].dynamic * (i === 0 ? 0.97 : i === keys.length - 1 ? 1 : 0.9),
          pan,
          0,
          jazz ? 0.41 : 0.225,
        )
      })
    }
    const strum = (s: number, len: number, gain: number, up = false) => {
      const keys = chord.slice(up ? 1 : 0)
      if (up) keys.reverse()
      const at = time(s) + r(-0.011, 0.004)
      const rate = r(0.006, 0.013)
      keys.forEach((key, i) => {
        play(
          'guitar',
          at + rate * i + r(-0.002, 0.002),
          key,
          span(s, len) * r(0.88, 1),
          gain * strength * r(0.77, 1.08),
          0.39 + i * 0.018,
          funk ? 1 : 0,
          len > 1.4 ? 0.115 : 0.037,
        )
      })
    }
    const scratch = (s: number) => hit('muted', s, 0.052, 0.44, 0, r(-0.7, 0.7), -0.006)
    if (jazz) {
      piano(b % 2 === 0 ? 0 : pick([0, 2, 4]), b % 2 === 0 ? 7.46 : 4.7, 0.232, chord, r(0.007, 0.021))
      if (b % 4 !== 3 && !down) {
        piano([10, 8, 6, 10][groove], r(1.7, 3.8), 0.163, chord.slice(1))
      }
      if (b % 4 === 3) piano(10, 4.1, 0.195, chord.slice(0, 3), 0.02)
    } else if (pop) {
      if (!solo || b % 2 === 0) piano(0, down ? 10 : 5.7, 0.194, chord, 0.011)
      if (!down && b % 2 === 0) piano(10, 2.1, 0.137, chord.slice(1))
      if (!down) {
        const cuts = b % 4 === 3 ? [0, 3, 7, 10] : comping
        for (const s of cuts)
          strum(s, s === 0 ? 2.36 : s === 6 || s === 7 ? 1.7 : 0.93, s === 0 ? 0.134 : 0.111, s % 4 !== 0)
        if (rng() < 0.53) scratch(5)
      }
    } else {
      if (b % 2 === 0 || bridge || down) piano(0, 5.75, 0.163, chord, 0.005)
      else piano(6, 2.12, 0.177, chord, 0.008)
      if (!down) {
        const cuts = b % 2 ? [2, 6, 9, 14] : comping
        for (const s of cuts) strum(s, s === 6 ? 1.6 : 0.62, s === 2 || s === 14 ? 0.168 : 0.119, s % 4 !== 2)
        scratch(1)
        if (rng() < 0.68) scratch(8)
        if (rng() < 0.64) scratch(13)
      }
    }
    part = 'lead'
    answer(song, bar, lead, null, time, step, (_, ...args) => play(...args))
    const line = current.phrase
    const isSax = lead === 'tenor',
      isPiano = lead === 'piano'
    const last = line.length - 1,
      soft = solo || down,
      phrase = r(0.94, 1.035) * strength
    const transpose = isSax || (!isPiano && funk) ? -12 : 0
    for (let i = 0; i < line.length; i++) {
      const [s, pitch, d] = line[i]
      const key = pitch + transpose
      const gap = (i === last ? 16 : line[i + 1][0]) - s
      const joined = gap <= d && i !== last
      const staccato = funk && d < 3 && !joined
      const touch = feelBar.accents[i]
      const length = span(s, Math.min(d, gap)) * (staccato ? 0.71 : touch.gate)
      const at = time(s) + delay + touch.start + r(-0.004, 0.005) + (isSax ? -0.025 : jazz ? 0.02 : 0)
      const accent = (i === 0 ? 1.04 : i === last ? 0.84 : d >= 3 ? 1.08 : 0.92) * (soft ? 0.94 : 1)
      const v =
        0.97 *
        (0.38 * accent + 0.62 * touch.dynamic) *
        phrase *
        (isSax ? 0.432 : isPiano ? (jazz ? 0.568 : 0.574) : 0.51)
      const grace = ((!i && s >= 2) || (d >= 4 && i > 0 && gap >= 4)) && rng() < (solo ? 0.46 : 0.16)
      if (grace && !isSax) {
        play(lead, at - r(0.045, 0.065), key - 1, 0.04, v * 0.42, 0.067, 0, 0.041)
      }
      const release = isSax ? (joined ? 0.05 : 0.102) : isPiano ? (jazz ? 0.405 : 0.251) : 0.082
      const layer = isPiano && accent > 1 && (!jazz || bridge) && rng() < 0.66 ? 1 : 0
      play(
        lead,
        at,
        key,
        length,
        v,
        isPiano ? 0.05 + (key - 70) * 0.009 : 0.097,
        layer,
        release,
        isSax ? (i === 0 ? r(0.33, 0.9) : d > 2 ? 0.26 : 0.035) : !isPiano && i === 0 ? 0.45 : 0,
      )
      if (isPiano && key >= 66 && d >= 3 && !grace && (rng() < 0.38 || (opening && i === 1))) {
        // Put the nearest chord tone a third or fourth below a sustained melody note.
        const options = chord
          .map((n) => n + 12 * Math.floor((key - 3 - n) / 12))
          .filter((n) => key - n <= 6 && n >= 59)
        if (options.length)
          play('piano', at - 0.012, Math.max(...options), length * 0.9, v * 0.47, -0.07, 0, 0.25)
      }
    }
  }
  // Reuse the dry buses so notes and release tails cross bar lines.
  const buffer = () => new Float32Array(SR * 9)
  left = buffer()
  right = buffer()
  for (; bar < first; bar++) arrange(0, bars[bar].frames / SR)
  silent = false
  return function nextBar(settings?: BandMix) {
    const frames = bars[bar].frames
    arrange(0, frames / SR, settings)
    bar++
    air(left, right, frames, [1.21, 1.19, 1.57][channel])
    const result: Stereo = [left.slice(0, frames), right.slice(0, frames)]
    carry(left, frames)
    carry(right, frames)
    return result
  }
}
