import type { Quality, Voice } from '../score.js'
import { dice } from '../../shared/song.js'
import { SR } from '../../shared/stations.js'

// The clocks and dynamics belong to the score. Performance changes only
// affect the instrument layers and mix. They never consume musical RNG.
export function instruments(seed: number, quality: Quality) {
  const ring = new Float32Array(2048)
  const { random, advance } = dice(seed ^ 0xfeb89c2)
  const frequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)

  // A damped travelling wave on a string. The initial deflection is a
  // triangle at the pluck point. Fractional delay tunes the loop between
  // integer samples, and the low-pass reflection absorbs the bright modes.
  // Read two points on the string to model the position of the pickup.
  function string(
    L: Float32Array,
    R: Float32Array,
    start: number,
    n: number,
    pitch: number,
    sustain: number,
    release: number,
    level: number,
    pan: number,
    kind: Voice,
    force: number,
    silent: boolean,
  ) {
    const bass = kind !== 'guitar' && kind !== 'clav'
    const upright = kind === 'plucked' || kind === 'upright'
    const clav = kind === 'clav'
    const hz = frequency(pitch)
    const touch = 0.11 + random() * 0.14 + (upright ? 0.08 : 0)
    const pickup = bass ? 0.34 : clav ? 0.15 : 0.235
    const loss = upright ? 0.44 : bass ? 0.32 : 0.19
    const delay = SR / hz - loss
    const size = Math.floor(delay)
    if (silent) return advance(size)
    const frac = delay - size
    const tap = Math.round(size * pickup)
    const damping = Math.exp(-(upright ? 2.45 : clav ? 3.5 : bass ? 1.32 : 1.75) / hz)
    const left = level * Math.sqrt(1 - pan),
      right = level * Math.sqrt(1 + pan)
    let previous = 0
    for (let i = 0; i < size; i++) {
      const p = i / size
      const displacement = 2 * (p < touch ? p / touch : (1 - p) / (1 - touch)) - 1
      const noise = (random() - 0.5) * (0.12 + force * 0.23) * (clav ? 2 : 1)
      ring[i] = displacement + noise
    }
    let head = 0,
      read = tap,
      prior = ring[size - 1],
      prev = prior
    const up = 1 / (SR * (clav ? 0.0009 : bass ? 0.007 : 0.0032))
    const fall = 1 / Math.max(1, release)
    for (let i = 0; i < n; i++) {
      const x = ring[head]
      const moved = x + frac * (prior - x)
      const voltage = x - ring[read]
      ring[head] = damping * (moved + loss * (prev - moved))
      prev = moved
      prior = x
      if (++head === size) head = 0
      if (++read === size) read = 0
      previous += (clav ? 0.81 : bass ? 0.21 : 0.51) * (voltage - previous)
      const gate = i < sustain ? 1 : Math.max(0, 1 - (i - sustain) * fall)
      const v = previous * Math.min(1, i * up) * gate * gate
      L[start + i] += left * v
      R[start + i] += right * v
    }
  }

  // Free vibration of a struck bar. Solve each damped mode with a second
  // order recurrence. The hammer excites upper modes more on a hard attack.
  function tine(
    L: Float32Array,
    R: Float32Array,
    start: number,
    n: number,
    pitch: number,
    sustain: number,
    release: number,
    level: number,
    pan: number,
    kind: Voice,
    force: number,
    silent: boolean,
  ) {
    const vibes = kind === 'vibes',
      piano = kind === 'piano'
    const hz = frequency(pitch)
    const left = level * Math.sqrt(1 - pan),
      right = level * Math.sqrt(1 + pan)
    const fall = 1 / Math.max(1, release)
    const drift = 0.0018 + 0.0012 * random()
    if (silent) return
    function mode(ratio: number, gain: number, decay: number) {
      if (ratio * hz > SR * 0.42) return
      const w = (2 * Math.PI * ratio * hz) / SR
      const radius = Math.exp(-decay / SR)
      const a = 2 * radius * Math.cos(w),
        b = radius * radius
      let y = 0,
        z = (-gain * Math.sin(w)) / radius
      const count = Math.min(n, Math.ceil((5.5 * SR) / decay))
      for (let i = 0; i < count; i++) {
        const next = a * y - b * z
        z = y
        y = next
        const gate = i < sustain ? 1 : Math.max(0, 1 - (i - sustain) * fall)
        const v = next * Math.min(1, i / 99) * gate * gate * Math.min(1, (count - i) / 112)
        L[start + i] += v * left
        R[start + i] += v * right
      }
    }
    if (piano) {
      // A neighbouring piano string vibrating under the same bridge.
      mode(1 - drift, 0.82, 1.58)
      mode(2.0014, 0.48, 2.1)
    } else {
      mode(1 + drift, 1, vibes ? 0.74 : 1.05)
      mode(vibes ? 4.006 : 2.012, 0.36 + force * 0.49, vibes ? 2.6 : 4.7)
      mode(vibes ? 9.91 : 6.266, 0.13 + force * 0.23, vibes ? 9 : 17)
    }
  }
  function body(
    L: Float32Array,
    R: Float32Array,
    kind: Voice,
    start: number,
    pitch: number,
    length: number,
    release: number,
    volume: number,
    pan: number,
    layer: number,
    detune: number,
    silent: boolean,
  ) {
    const sustain = length * SR,
      off = release * SR
    const n = Math.min(L.length - start, Math.ceil(sustain + off))
    const hit = Math.min(1, volume * 1.3 + 0.39 * layer)
    const bass = ['bass', 'plucked', 'upright'].includes(kind)
    if (kind === 'clav') {
      string(L, R, start, n, pitch, sustain, off, volume * 0.89, pan, kind, hit, silent)
    } else if (!quality.light && length > 0.07) {
      if (kind === 'guitar' || bass) {
        string(
          L,
          R,
          start,
          n,
          pitch + detune,
          sustain,
          off,
          volume * (bass ? 0.074 : 0.098),
          pan,
          kind,
          hit,
          silent,
        )
      } else if (
        kind === 'vibes' ||
        kind === 'pianet' ||
        kind === 'wurli' ||
        (kind === 'piano' && volume > 0.186)
      ) {
        tine(
          L,
          R,
          start,
          n,
          pitch + detune,
          sustain,
          off,
          volume * (kind === 'piano' ? 0.046 : 0.072),
          pan,
          kind,
          hit,
          silent,
        )
      }
    }
  }
  return body
}
