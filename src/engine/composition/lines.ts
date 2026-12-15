import type { Harmony, Note, Palette, Phrase, Role, Theme, Voice } from '../score.js'
import type { Identity } from '../../shared/music.js'
import * as Tonal from 'tonal'
import learned from '../../../assets/models/lines.json'
import forms from '../../../assets/models/forms.json'
import { dice } from '../../shared/song.js'

// Two small networks trained on melodies with their chords. The first hears
// the spacing of the last six notes and says when the next one lands. The
// second hears the chord and key as well and says which way the line moves.
const history = 6,
  longest = 24,
  widest = 12
type Packed = (string | number)[][]
function unpack(packed: Packed, sizes: number[]) {
  const layers = packed.map(([scale, bytes]) => {
    if (typeof scale !== 'number' || typeof bytes !== 'string') throw Error('Invalid network weights')
    return Float32Array.from(atob(bytes), (x) => ((x.charCodeAt(0) << 24) >> 24) * scale)
  })
  const hidden = sizes.slice(0, -1).map((n) => new Float32Array(n))
  const out = new Float32Array(sizes.at(-1)!)
  // The first layer sums one embedding row per input. Later layers are dense.
  return function run(rows: number[]) {
    const first = hidden[0],
      n = first.length
    first.fill(0)
    for (const row of rows) for (let i = 0; i < n; i++) first[i] += layers[0][row * n + i]
    for (let i = 0; i < n; i++) first[i] = Math.tanh(first[i])
    let from = first
    for (let k = 1; k < sizes.length; k++) {
      const to = k === sizes.length - 1 ? out : hidden[k]
      const w = layers[2 * k - 1],
        bias = layers[2 * k]
      to.set(bias)
      for (let i = 0; i < from.length; i++) {
        const v = from[i]
        for (let j = 0; j < to.length; j++) to[j] += v * w[i * to.length + j]
      }
      if (to !== out) for (let j = 0; j < to.length; j++) to[j] = Math.tanh(to[j])
      from = to
    }
    return out
  }
}
let loaded: { rhythm: (rows: number[]) => Float32Array; pitch: (rows: number[]) => Float32Array } | undefined
export function networks() {
  const { rhythm, pitch, sizes } = learned.lofi
  return (loaded ??= { rhythm: unpack(rhythm, sizes.rhythm), pitch: unpack(pitch, sizes.pitch) })
}

interface VoiceRange {
  low: number
  high: number
  center: number
}
const voiceRanges: Partial<Record<Voice, VoiceRange>> = {
  archtop: { low: 50, high: 76, center: 63 },
  nylon: { low: 50, high: 76, center: 63 },
  tenor: { low: 48, high: 74, center: 61 },
  harmon: { low: 58, high: 78, center: 67 },
  harp: { low: 55, high: 79, center: 67 },
  guitar: { low: 54, high: 78, center: 65 },
  wurli: { low: 55, high: 79, center: 66 },
  pianet: { low: 55, high: 79, center: 66 },
  parlor: { low: 56, high: 80, center: 67 },
  vibes: { low: 62, high: 80, center: 69 },
}
function voiceRange(voice: Voice): VoiceRange {
  return voiceRanges[voice] ?? { low: 56, high: 80, center: 67 }
}

export interface LofiUnit {
  role: Role
  hook: boolean
  voices: number
  density: number
  loud: number
  run: number
  runLength: number
  occurrence: number
  lastOccurrence: boolean
  section: number
  name: string
}
export interface LofiPlan {
  units: LofiUnit[]
  hookRole: Role
  verseRole?: Role
}

// The five chord families the pitch network was trained with.
function family(h: Harmony) {
  const has = (step: number) => h.tones.includes((h.home + step) % 12)
  if (h.third === 3 && h.fifth === 6) return has(10) ? 3 : 4
  if (h.third === 3) return 1
  return has(10) ? 2 : 0
}
const scales = [
  [0, 2, 4, 5, 7, 9, 11],
  [0, 2, 3, 5, 7, 8, 10],
]
type EndBucket = '1-2' | '3-4' | '5-8' | '9+'
type MelodyClass = 'verse' | 'hook'
type ReturnMode = 'exact' | 'tail-rhy' | 'half-rhy' | 'tail-diff' | 'half-diff' | 'full-diff'

interface Line {
  ticks: number[]
  pitches: number[]
}
interface PhraseData {
  line: Line
  bars: Theme[]
  pattern: string
  endBucket: EndBucket
  barOnsets: number[][]
}
interface RoleTheme {
  harmony: Harmony[]
  cls: MelodyClass
  baseCenter: number
  targetPeak: number
  air: number
  baseDensity: number
  question: PhraseData
  answer: PhraseData
  pickupToAnswer: boolean
  pickupToQuestion: boolean
}
interface Plan {
  low: number
  high: number
  barCenter: [number, number, number, number]
  targetPeak: number
  isHook: boolean
  isAnswer: boolean
  targetEndDeg: number
  requireEndChordTone: boolean
  keep?: Line
  echo?: Line
  avoid?: Map<number, number>
}

export function isMelodicRole(role: Role): boolean {
  return role === 'A' || role === 'B' || role === 'C' || role === 'D'
}
function sameOnsets(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}
function joinBarOnsets(bars: number[][]): number[] {
  const out: number[] = []
  for (let b = 0; b < 4; b++) for (const t of bars[b]) out.push(b * 16 + t)
  return out
}
function sliceLine(line: Line, fromTick: number, toTick: number): Line {
  const ticks: number[] = []
  const pitches: number[] = []
  for (let i = 0; i < line.ticks.length; i++) {
    const t = line.ticks[i]
    if (t >= fromTick && t < toTick) {
      ticks.push(t)
      pitches.push(line.pitches[i])
    }
  }
  return { ticks, pitches }
}
function cloneThemes(bars: Theme[]): Theme[] {
  return bars.map((b) => ({ ...b, phrase: b.phrase.map(([s, p, d]): Note => [s, p, d]) }))
}
function sanitizePhrase(phrase: Phrase, range: VoiceRange): Phrase {
  const sorted = phrase
    .map(([s, p, d]): Note => {
      let midi = Math.round(p)
      while (midi < range.low) midi += 12
      while (midi > range.high) midi -= 12
      return [Math.max(0, Math.min(15, Math.round(s))), midi, Math.max(1, Math.round(d))]
    })
    .sort((a, b) => a[0] - b[0])
  const out: Phrase = []
  for (const note of sorted) {
    if (out.length && out.at(-1)![0] === note[0]) continue
    out.push(note)
  }
  for (let i = 0; i < out.length; i++) {
    const limit = i + 1 < out.length ? out[i + 1][0] : 16
    out[i][2] = Math.max(1, Math.min(out[i][2], limit - out[i][0]))
  }
  return out
}
function fitVoice(bars: Theme[], range: VoiceRange): Theme[] {
  const notes = bars.flatMap((b) => b.phrase.map((n) => n[1]))
  if (!notes.length) return cloneThemes(bars)
  let bestShift = 0,
    bestScore = Infinity
  for (const shift of [-24, -12, 0, 12, 24]) {
    let outOfRange = 0,
      sum = 0
    for (const p of notes) {
      const q = p + shift
      if (q < range.low) outOfRange += range.low - q
      else if (q > range.high) outOfRange += q - range.high
      sum += q
    }
    const mean = sum / notes.length
    const score = outOfRange * 10 + Math.abs(mean - range.center)
    if (score < bestScore) {
      bestScore = score
      bestShift = shift
    }
  }
  return bars.map((b) => ({
    ...b,
    phrase: sanitizePhrase(
      b.phrase.map(([s, p, d]): Note => [s, p + bestShift, d]),
      range,
    ),
  }))
}

export function writeLofi(
  meta: Identity,
  plan: LofiPlan,
  palette: Palette,
  roleHarmony: Partial<Record<Role, Harmony[]>>,
  minor: boolean,
): Theme[][] {
  const { pick, random } = dice(meta.seed ^ 0x51f0c3a7)
  const net = networks()
  const tonic = Tonal.Note.chroma(meta.key)!
  const scale = scales[+minor].map((n) => (n + tonic) % 12)
  const openSet = minor ? [7, 10] : [2, 7]
  const closedSet = minor ? [0, 3] : [0, 4]
  const leadRange = voiceRange(palette.lead)
  const secondVoice = palette.second ?? palette.keys
  const voiceFor = (u: LofiUnit) => (u.voices === 2 ? secondVoice : palette.lead)
  const noise = () => -Math.log(-Math.log(0.00001 + 0.99998 * random()))
  const spacing = (gap: number) => Math.min(longest, gap)

  function weightedKey<T extends string>(weights: Record<T, number>): T {
    const entries = Object.entries(weights) as [T, number][]
    let total = 0
    for (const [, w] of entries) total += w
    let r = random() * total
    for (const [k, w] of entries) {
      r -= w
      if (r <= 0) return k
    }
    return entries.at(-1)![0]
  }
  function weightedIndex(vec: number[]): number {
    let total = 0
    for (const w of vec) total += w
    let r = random() * total
    for (let i = 0; i < vec.length; i++) {
      r -= vec[i]
      if (r <= 0) return i
    }
    return vec.length - 1
  }

  function samplePattern(cls: MelodyClass, lockFirstTwo?: 'same' | 'diff'): string {
    const dist = forms.melody.rhythm[cls]
    if (lockFirstTwo === 'same') {
      return weightedKey({
        aabc: dist.aabc,
        aabb: dist.other * 0.45,
        aaab: dist.other * 0.15,
      })
    }
    if (lockFirstTwo === 'diff') {
      return weightedKey({
        abcd: dist.abcd,
        abac: dist.abac,
        abcb: dist.abcb,
        abab: dist.abab,
        abcc: dist.other * 0.5,
        abca: dist.other * 0.5,
      })
    }
    const raw = weightedKey(dist as Record<string, number>)
    if (raw === 'other') return pick(['abcc', 'aabb', 'abca', 'aaab'])
    return raw
  }

  function sampleEndBucket(cls: MelodyClass): EndBucket {
    return weightedKey(forms.melody.phrase.endDur[cls] as Record<EndBucket, number>)
  }

  function sampleEndDegree(
    cls: MelodyClass,
    isAnswer: boolean,
    bar: Harmony,
  ): { deg: number; chordTone: boolean } {
    const base = forms.melody.land.last[minor ? 'min' : 'maj'][cls]
    const wantChordTone = random() < 0.78
    const weights = base.map((w, deg) => {
      let factor = w + (scale.includes((tonic + deg) % 12) ? 0.005 : 0)
      if (isAnswer) {
        if (closedSet.includes(deg)) factor *= 2.8
        else if (openSet.includes(deg)) factor *= 0.55
      } else {
        if (openSet.includes(deg)) factor *= 2.8
        else if (deg === 0) factor *= 0.3
      }
      const inChord = bar.tones.includes((tonic + deg) % 12)
      if (wantChordTone && inChord) factor *= 3.0
      else if (wantChordTone && !inChord) factor *= 0.08
      return factor
    })
    const deg = weightedIndex(weights)
    const pc = (tonic + deg) % 12
    const chordTone = wantChordTone || bar.tones.includes(pc)
    return { deg, chordTone }
  }

  function maxEndTickForBucket(bucket: EndBucket, leavePickupRoom: boolean): number {
    if (bucket === '9+') return leavePickupRoom ? 2 : 6
    if (bucket === '5-8') return leavePickupRoom ? 5 : 9
    if (bucket === '3-4') return leavePickupRoom ? 7 : 11
    return leavePickupRoom ? 9 : 13
  }

  // Continue a rhythm from its last notes until limit (exclusive), one gap at a time.
  function onsets(ticks: number[], limit: number, air: number) {
    const out = ticks.slice()
    for (;;) {
      const last = out.at(-1)!
      const rows = [150 + (last % 16)]
      let run = 0
      for (let k = 0; k < history; k++) {
        const a = out[out.length - 1 - k],
          b = out[out.length - 2 - k]
        rows.push(k * 25 + (b === undefined ? 0 : spacing(a - b)))
      }
      for (let k = out.length - 1; k > 0 && out[k] - out[k - 1] < 6; k--) run++
      rows.push(166 + Math.min(15, run))
      const logits = net.rhythm(rows)
      let best = -Infinity,
        gap = 4
      for (let g = 1; g <= longest; g++) {
        const busy = g === 1 && run >= 2 ? 2.2 : 0
        const loose = (last + g) % 2 ? (g === 1 ? 0.65 : 1.45) : 0
        const value = logits[g - 1] + noise() * 0.78 + (g >= 4 ? air : 0) - busy - loose
        if (value > best) {
          best = value
          gap = g
        }
      }
      let next = last + gap
      if (next % 16 >= 13) next += 16 - (next % 16)
      if (next >= limit) return out
      out.push(next)
    }
  }

  function entryAfter(): number {
    const table = learned.lofi.entry
    let best = -Infinity,
      at = 2
    for (const s of [2, 4, 6, 8]) {
      const value = Math.log(table[s] + 1) + noise() * 0.9
      if (value > best) {
        best = value
        at = s
      }
    }
    return at
  }

  interface RhythmOpts {
    pattern: string
    startKind: 'b1' | 'after'
    endBucket: EndBucket
    air: number
    minNotes: number
    maxNotes: number
    leavePickupRoom?: boolean
    lockedBars?: (number[] | undefined)[]
    diffBars?: (number[] | undefined)[]
  }

  function buildRhythm(opts: RhythmOpts): { ticks: number[]; barOnsets: number[][] } {
    const {
      pattern,
      startKind,
      endBucket,
      air,
      minNotes,
      maxNotes,
      leavePickupRoom = false,
      lockedBars,
      diffBars,
    } = opts
    const endMax = maxEndTickForBucket(endBucket, leavePickupRoom)
    const bar3Char = pattern[3]
    let bestBars: number[][] | undefined
    let bestErr = Infinity

    for (let attempt = 0; attempt < 16; attempt++) {
      const bars: number[][] = []
      const all: number[] = []

      for (let b = 0; b < 4; b++) {
        const locked = lockedBars?.[b]
        if (locked) {
          bars.push(locked.slice())
          for (const t of locked) all.push(b * 16 + t)
          continue
        }
        const ch = pattern[b]
        const prevIdx = pattern.indexOf(ch)
        if (prevIdx >= 0 && prevIdx < b) {
          const copied = bars[prevIdx].slice()
          bars.push(copied)
          for (const t of copied) all.push(b * 16 + t)
          continue
        }

        const isEndBounded = b === 3 || ch === bar3Char
        const limitInBar = isEndBounded ? endMax + 1 : 13
        let chosen: number[] | undefined

        for (let tries = 0; tries < 10; tries++) {
          let generated: number[]
          if (b === 0) {
            const firstTick = startKind === 'b1' ? 0 : Math.min(limitInBar - 1, entryAfter())
            generated = onsets([firstTick], limitInBar, air)
          } else {
            const seed = all.length ? all : [0]
            const extended = onsets(seed, b * 16 + limitInBar, air)
            generated = extended.filter((t) => t >= b * 16).map((t) => t - b * 16)
            if (!generated.length) {
              const startTick = pick(limitInBar <= 4 ? [0, 2] : [0, 2, 4])
              generated = onsets([b * 16 + Math.min(startTick, limitInBar - 1)], b * 16 + limitInBar, air)
                .filter((t) => t >= b * 16)
                .map((t) => t - b * 16)
            }
          }
          // Ensure non-empty and within limitInBar
          generated = generated.filter((t) => t >= 0 && t < limitInBar)
          if (!generated.length) generated = [0]
          // For bar 3 with long endBucket, avoid overcrowding the bar before the landing note.
          if (b === 3 && (endBucket === '9+' || endBucket === '5-8') && generated.length > 3) {
            generated = generated.slice(0, endBucket === '9+' ? 2 : 3)
          }
          // Respect distinct-letter constraint from pattern
          let collides = false
          for (let prev = 0; prev < b; prev++) {
            if (pattern[prev] !== ch && sameOnsets(generated, bars[prev])) {
              collides = true
              break
            }
          }
          // Respect diffBars constraint (for rewritten bars in returning sections)
          if (!collides && diffBars?.[b] && sameOnsets(generated, diffBars[b]!)) {
            collides = true
          }
          if (!collides) {
            chosen = generated
            break
          }
          if (!chosen) chosen = generated
        }

        bars.push(chosen!)
        for (const t of chosen!) all.push(b * 16 + t)
      }

      const total = all.length
      const err = total < minNotes ? minNotes - total : total > maxNotes ? total - maxNotes : 0
      if (err === 0) return { ticks: all, barOnsets: bars }
      if (err < bestErr) {
        bestErr = err
        bestBars = bars
      }
    }

    return { ticks: joinBarOnsets(bestBars!), barOnsets: bestBars! }
  }

  function pitches(bars: Harmony[], ticks: number[], pPlan: Plan): { line: Line; cost: number } {
    const { low, high, barCenter, keep, echo, avoid, targetEndDeg, requireEndChordTone, isAnswer } = pPlan
    const keepMap = keep ? new Map(keep.ticks.map((t, i) => [t, keep.pitches[i]])) : undefined
    const out: number[] = []
    const moves: number[] = []
    let cost = 0
    for (const [n, tick] of ticks.entries()) {
      const barIdx = tick >> 4
      const bar = bars[barIdx]
      const center = barCenter[barIdx]
      const last = n === ticks.length - 1
      const after = spacing((ticks[n + 1] ?? tick + longest) - tick)
      const kept = keepMap?.get(tick)
      const accent = last || after >= 3 || n === 0
      const degree = (p: number) => (p - bar.home + 120) % 12
      const keyDeg = (p: number) => (p - tonic + 120) % 12
      const stable = (p: number) => [0, bar.third, bar.fifth].includes(degree(p))
      const fits = (p: number) => bar.tones.includes(p % 12) && degree(p) !== 1
      const avoided = avoid?.get(tick)
      let choice = kept
      if (choice === undefined && n === 0) {
        let best = -Infinity
        for (
          let p = Math.max(low, Math.round(center) - 6);
          p <= Math.min(high, Math.round(center) + 6);
          p++
        ) {
          if (!fits(p)) continue
          const value =
            (degree(p) ? (stable(p) ? 0.9 : 0.6) : 0.2) -
            Math.abs(p - center) * 0.14 -
            (avoided === p ? 2.0 : 0) +
            noise() * 0.8
          if (value > best) {
            best = value
            choice = p
          }
        }
        if (choice === undefined) {
          for (let p = low; p <= high; p++) {
            if (bar.tones.includes(p % 12)) {
              choice = p
              break
            }
          }
        }
      }
      if (choice === undefined) {
        const previous = out[n - 1]
        const gap = spacing(tick - ticks[n - 1])
        const rows = [306 + gap, 331 + (tick % 16), 347 + after]
        for (let k = 0; k < history; k++) {
          const move = moves[moves.length - 1 - k]
          const a = ticks[n - 1 - k],
            b = ticks[n - 2 - k]
          rows.push(k * 26 + (move === undefined ? 0 : move + widest + 1))
          rows.push(156 + k * 25 + (b === undefined || move === undefined ? 0 : spacing(a - b)))
        }
        let run = 0
        for (let k = n - 1; k > 0 && ticks[k] - ticks[k - 1] < 6; k--) run++
        rows.push(372 + degree(previous), 385 + family(bar))
        rows.push(391 + keyDeg(previous) + 13 * +minor)
        rows.push(417 + Math.max(-6, Math.min(6, Math.round((previous - center) / 2))) + 6)
        rows.push(430 + Math.min(15, run))
        const logits = net.pitch(rows)
        let total = 0
        for (const v of logits) total += Math.exp(v)
        const answer = echo?.pitches[echo.ticks.indexOf(tick - 32)]
        let best = -Infinity
        for (let p = Math.max(low, previous - widest); p <= Math.min(high, previous + widest); p++) {
          const move = p - previous
          const tone = fits(p)
          const inKey = scale.includes(p % 12)
          if (last) {
            if (requireEndChordTone && !tone) continue
            if (!tone && !inKey) continue
          } else if (!tone && accent) {
            continue
          }
          const kd = keyDeg(p)
          const endBonus = last
            ? (kd === targetEndDeg ? 2.6 : 0) +
              (isAnswer
                ? closedSet.includes(kd)
                  ? 0.9
                  : 0
                : openSet.includes(kd)
                  ? 0.9
                  : kd === 0
                    ? -0.8
                    : 0) +
              (tone ? (stable(p) ? 1.1 : 0.4) : -0.5)
            : tone
              ? accent && !degree(p)
                ? -0.35
                : 0
              : inKey
                ? -0.7
                : -2.4
          const value =
            logits[move + widest] +
            noise() * 0.72 +
            endBonus -
            Math.max(0, Math.abs(move) - 7) * 0.45 -
            (move === 0 ? (moves.at(-1) === 0 ? 3.2 : 1.7) : 0) -
            Math.abs(p - center) * 0.12 -
            Math.max(0, Math.abs(p - center) - 6) * 0.35 -
            (answer === undefined ? 0 : Math.min(6, Math.abs(p - answer)) * 0.32) -
            (avoided === p ? 2.2 : 0)
          if (value > best) {
            best = value
            choice = p
          }
        }
        choice ??= Math.max(low, Math.min(high, previous))
        const clampedMove = Math.max(-widest, Math.min(widest, choice - previous))
        cost -= logits[clampedMove + widest] - Math.log(total)
      }
      if (n) moves.push(choice! - out[n - 1])
      out.push(choice!)
    }
    return { line: { ticks, pitches: out }, cost: cost / Math.max(1, ticks.length) }
  }

  // Judge a whole phrase the way a listener would: singable intervals, resolved
  // passing notes, intended contour peak and cadence.
  function review(bars: Harmony[], { ticks, pitches: notes }: Line, pPlan: Plan) {
    let cost = 0,
      runs = 0
    const top = Math.max(...notes),
      bottom = Math.min(...notes)
    for (let n = 0; n < notes.length; n++) {
      const bar = bars[ticks[n] >> 4]
      const move = n ? notes[n] - notes[n - 1] : 0
      const before = n > 1 ? notes[n - 1] - notes[n - 2] : 0
      const next = notes[n + 1]
      const last = n === notes.length - 1
      if (!bar.tones.includes(notes[n] % 12)) {
        const allowScaleEnd =
          last &&
          !pPlan.requireEndChordTone &&
          scale.includes(notes[n] % 12) &&
          (notes[n] - tonic + 120) % 12 === pPlan.targetEndDeg &&
          Math.abs(move) <= 2
        if (!allowScaleEnd) {
          const step = next === undefined ? 99 : Math.abs(next - notes[n])
          const lands = next !== undefined && bars[ticks[n + 1] >> 4].tones.includes(next % 12)
          const reach = scale.includes(notes[n] % 12) ? 2 : 1
          if (step === 0 || step > reach || !lands) cost += 5
        }
      }
      const span = Math.abs(move)
      if (span > 7) cost += (span - 7) * 0.8
      if (n && span === 0) cost += 0.7
      if (Math.abs(before) > 5 && Math.sign(move) === Math.sign(before)) cost += 1.2
      runs = n > 1 && move === before ? runs + 1 : 0
      if (runs >= 2) cost += 1.4
    }
    cost += Math.max(0, 5 - (top - bottom)) * 0.8 + Math.max(0, top - bottom - 14) * 0.5
    const peak = ticks[notes.indexOf(top)] >> 4
    if (peak === pPlan.targetPeak) cost -= 0.7
    if (pPlan.isHook && peak === 3) cost += 0.85
    if (new Set(notes).size < Math.min(4, notes.length)) cost += 2
    if (pPlan.avoid && pPlan.avoid.size > 0) {
      let same = 0
      for (let i = 0; i < ticks.length; i++) {
        if (pPlan.avoid.get(ticks[i]) === notes[i]) same++
      }
      if (same === pPlan.avoid.size) cost += 3.0
    }
    return cost
  }

  function write(bars: Harmony[], ticks: number[], pPlan: Plan, takes: number): Line {
    let best = Infinity,
      choice: Line | undefined
    for (let k = 0; k < takes; k++) {
      const take = pitches(bars, ticks, pPlan)
      const score = review(bars, take.line, pPlan) + take.cost * 0.9
      if (score < best) {
        best = score
        choice = take.line
      }
    }
    return choice!
  }

  function realizePhrase(
    bars: Harmony[],
    line: Line,
    cls: MelodyClass,
    endBucket: EndBucket,
    range: VoiceRange,
    leavePickupRoom = false,
  ): Theme[] {
    const { ticks, pitches: notes } = line
    const silBucket = weightedKey(forms.melody.phrase.sil[cls] as Record<string, number>)
    const wantSil =
      silBucket === '0' ? 0 : silBucket === '1-2' ? 2 : silBucket === '3-4' ? 4 : silBucket === '5-8' ? 6 : 8
    return bars.map((bar, i) => {
      const phrase: Phrase = []
      for (let n = 0; n < ticks.length; n++) {
        const tick = ticks[n]
        if (tick >> 4 !== i) continue
        const s = tick & 15
        const isLast = n === ticks.length - 1
        if (isLast) {
          const maxEnd = leavePickupRoom ? 12 : 16
          const avail = Math.max(1, maxEnd - s)
          let dur: number
          if (endBucket === '9+') {
            const raw = pick([9, 10, 12])
            const cap = Math.max(Math.min(9, avail), avail - Math.min(wantSil, Math.max(0, avail - 9)))
            dur = Math.min(avail, Math.max(Math.min(9, avail), Math.min(raw, cap)))
          } else if (endBucket === '5-8') {
            const raw = pick([5, 6, 7, 8])
            const cap = Math.max(Math.min(5, avail), avail - Math.min(wantSil, Math.max(0, avail - 5)))
            dur = Math.min(avail, Math.max(Math.min(5, avail), Math.min(raw, cap)))
          } else if (endBucket === '3-4') {
            dur = Math.min(avail, pick([3, 4]))
          } else {
            dur = Math.min(avail, pick([1, 2]))
          }
          phrase.push([s, notes[n], Math.max(1, Math.min(dur, 16 - s))])
        } else {
          const gap = ticks[n + 1] - tick
          const hold = gap <= 4 ? gap : Math.min(gap, pick([4, 5, 6, 8]))
          const nextInBar = ticks[n + 1] >> 4 === i ? ticks[n + 1] & 15 : 16
          phrase.push([s, notes[n], Math.max(1, Math.min(hold, nextInBar - s))])
        }
      }
      return { ...bar, phrase: sanitizePhrase(phrase, range) }
    })
  }

  function makeBarCenter(
    center: number,
    targetPeak: number,
    style: 'verse' | 'hook' | 'pre' | 'bridge',
  ): [number, number, number, number] {
    if (style === 'hook') {
      if (targetPeak === 0) return [center + 2.2, center + 1.2, center + 0.2, center - 1.4]
      if (targetPeak === 1) return [center + 1.2, center + 2.4, center + 0.4, center - 1.4]
      return [center + 0.6, center + 1.4, center + 2.0, center - 1.4]
    }
    if (style === 'pre') {
      return [center - 1.5, center, center + 1.4, center + 2.2]
    }
    if (style === 'bridge') {
      return [center + 0.5, center + 1.5, center + 2.2, center - 0.5]
    }
    // verse: lower, peaking in bar 0 or bar 2
    const out: [number, number, number, number] = [center, center - 0.3, center, center - 1.0]
    out[targetPeak] += 1.5
    return out
  }

  function addPickup(prevBars: Theme[], nextBars: Theme[], range: VoiceRange) {
    const nextFirst = nextBars[0].phrase[0]
    if (!nextFirst || nextFirst[0] > 2) return
    const bar3 = prevBars[3]
    const last = bar3.phrase.at(-1)
    const endTick = last ? last[0] + last[2] : 0
    if (endTick > 12) return
    // Avoid corrupting bar-3 rhythm identity if bar 3 repeats an earlier bar
    const prevOnsets = prevBars.slice(0, 3).map((b) => b.phrase.map((n) => n[0]))
    const bar3Onsets = bar3.phrase.map((n) => n[0])
    if (prevOnsets.some((o) => sameOnsets(o, bar3Onsets))) return

    const target = nextFirst[1]
    // Find nearby diatonic scale pitches inside range
    const scaleNotes: number[] = []
    for (let p = range.low; p <= range.high; p++) {
      if (scale.includes(p % 12)) scaleNotes.push(p)
    }
    if (!scaleNotes.length) return
    let idx = scaleNotes.findIndex((p) => p >= target)
    if (idx < 0) idx = scaleNotes.length - 1
    if (idx > 0 && Math.abs(scaleNotes[idx - 1] - target) < Math.abs(scaleNotes[idx] - target)) idx--

    const twoNote = endTick <= 10 && random() < 0.55
    const up = random() < 0.72
    const added: Note[] = []
    if (twoNote) {
      const p2 = up ? scaleNotes[Math.max(0, idx - 1)] : scaleNotes[Math.min(scaleNotes.length - 1, idx + 1)]
      const p1 = up ? scaleNotes[Math.max(0, idx - 2)] : scaleNotes[Math.min(scaleNotes.length - 1, idx + 2)]
      added.push([12, p1, 2], [14, p2, 2])
    } else {
      const p1 = up ? scaleNotes[Math.max(0, idx - 1)] : scaleNotes[Math.min(scaleNotes.length - 1, idx + 1)]
      added.push([14, p1, 2])
    }
    bar3.phrase = sanitizePhrase([...bar3.phrase, ...added], range)
  }

  // Decide song-level base register from the palette lead before writing.
  const songCenter = Math.max(
    leadRange.low + 7,
    Math.min(leadRange.high - 7, leadRange.center + pick([-2, -1, 0, 1, 2])),
  )
  const verseCenter = songCenter - 1.3
  const hookCenter = songCenter + 1.2

  // Gather distinct melodic roles present in the blueprint and their first-occurrence context.
  const melodicRoles: Role[] = []
  const roleFirstUnit = new Map<Role, number>()
  const roleMeanDensity = new Map<Role, number>()
  const hookFirstUnit = Math.max(
    0,
    plan.units.findIndex((u) => u.role === plan.hookRole),
  )
  for (const [i, u] of plan.units.entries()) {
    if (!isMelodicRole(u.role)) continue
    if (!melodicRoles.includes(u.role)) {
      melodicRoles.push(u.role)
      roleFirstUnit.set(u.role, i)
    }
  }
  for (const r of melodicRoles) {
    const firstOccUnits = plan.units.filter((u) => u.role === r && u.occurrence === 0)
    const meanD = firstOccUnits.reduce((s, u) => s + u.density, 0) / Math.max(1, firstOccUnits.length)
    roleMeanDensity.set(r, meanD)
  }

  // Write the primary 8-bar period (Question + Answer) for each melodic role.
  const themes = new Map<Role, RoleTheme>()
  let hasOther = false
  for (const r of melodicRoles) {
    const h = roleHarmony[r]!
    const isHook = r === plan.hookRole
    const isVerse = r === plan.verseRole
    const cls: MelodyClass = isHook ? 'hook' : 'verse'
    const meanD = roleMeanDensity.get(r) ?? 1

    let style: 'verse' | 'hook' | 'pre' | 'bridge'
    let center: number
    let baseAir: number
    let minNotes: number, maxNotes: number
    if (isHook) {
      style = 'hook'
      center = hookCenter
      baseAir = -0.36 - (meanD - 1) * 0.16
      minNotes = 14
      maxNotes = 17
    } else if (isVerse) {
      style = 'verse'
      center = verseCenter
      baseAir = -0.24 - (meanD - 1) * 0.16
      minNotes = 13
      maxNotes = 16
    } else {
      const beforeHook = (roleFirstUnit.get(r) ?? 99) < hookFirstUnit
      style = beforeHook ? 'pre' : 'bridge'
      if (!hasOther) {
        center = beforeHook ? songCenter + 0.5 : songCenter + pick([-2.5, 2.5])
        hasOther = true
      } else {
        center = songCenter - 2.0
      }
      baseAir = (beforeHook ? -0.2 : 0.05) - (meanD - 1) * 0.14
      minNotes = 12
      maxNotes = 15
    }
    center = Math.max(leadRange.low + 5, Math.min(leadRange.high - 5, center))

    const peakVec = forms.melody.peak[cls]
    const targetPeak = isHook
      ? weightedIndex([peakVec[0] * 1.2, peakVec[1] * 1.25, peakVec[2] * 0.75, peakVec[3] * 0.25])
      : weightedIndex(peakVec)
    const barCenter = makeBarCenter(center, targetPeak, style)

    const patQ = samplePattern(cls)
    const startQ: 'b1' | 'after' = random() < 0.79 ? 'b1' : 'after'
    const endBucketQ = sampleEndBucket(cls)
    const patQRepeatsBar3 = patQ.slice(0, 3).includes(patQ[3])
    const pickupToAnswer = !patQRepeatsBar3 && startQ === 'b1' && random() < 0.68

    const rQ = buildRhythm({
      pattern: patQ,
      startKind: startQ,
      endBucket: endBucketQ,
      air: baseAir,
      minNotes,
      maxNotes,
      leavePickupRoom: pickupToAnswer,
    })
    const endQ = sampleEndDegree(cls, false, h[3])
    const lineQ = write(
      h,
      rQ.ticks,
      {
        low: leadRange.low,
        high: leadRange.high,
        barCenter,
        targetPeak,
        isHook,
        isAnswer: false,
        targetEndDeg: endQ.deg,
        requireEndChordTone: endQ.chordTone,
      },
      12,
    )
    const barsQ = realizePhrase(h, lineQ, cls, endBucketQ, leadRange, pickupToAnswer)
    const question: PhraseData = {
      line: lineQ,
      bars: barsQ,
      pattern: patQ,
      endBucket: endBucketQ,
      barOnsets: rQ.barOnsets,
    }

    // Answer phrase: keeps first two bars (or bar 0 + echoed bar 1) and ends closed.
    const sameFirstTwo = sameOnsets(rQ.barOnsets[0], rQ.barOnsets[1])
    let patA = samplePattern(cls, sameFirstTwo ? 'same' : 'diff')
    let endBucketA = sampleEndBucket(cls)
    // If patA repeats bar 0 or 1 into bar 3, fit endBucketA or fall back only if the bar ends too late.
    const repeatSourceLast =
      patA[3] === 'b' ? (rQ.barOnsets[1].at(-1) ?? 0) : patA[3] === 'a' ? (rQ.barOnsets[0].at(-1) ?? 0) : -1
    if (repeatSourceLast >= 0) {
      if (repeatSourceLast > 11) {
        patA = sameFirstTwo ? 'aabc' : pick(['abcd', 'abac'])
      } else if (endBucketA === '9+' && repeatSourceLast > 7) {
        endBucketA = '5-8'
      }
    }
    const patARepeatsBar3 = patA.slice(0, 3).includes(patA[3])
    const pickupToQuestion = !patARepeatsBar3 && startQ === 'b1' && random() < 0.62

    const rA = buildRhythm({
      pattern: patA,
      startKind: startQ,
      endBucket: endBucketA,
      air: baseAir,
      minNotes,
      maxNotes,
      leavePickupRoom: pickupToQuestion,
      lockedBars: [rQ.barOnsets[0], rQ.barOnsets[1], undefined, undefined],
    })
    const keepFullHalf = random() < 0.68
    const keepLine = sliceLine(lineQ, 0, keepFullHalf ? 32 : 16)
    const endA = sampleEndDegree(cls, true, h[3])
    const lineA = write(
      h,
      rA.ticks,
      {
        low: leadRange.low,
        high: leadRange.high,
        barCenter,
        targetPeak,
        isHook,
        isAnswer: true,
        targetEndDeg: endA.deg,
        requireEndChordTone: endA.chordTone,
        keep: keepLine,
        echo: sliceLine(lineQ, 0, 16),
      },
      12,
    )
    const barsA = realizePhrase(h, lineA, cls, endBucketA, leadRange, pickupToQuestion)
    const answer: PhraseData = {
      line: lineA,
      bars: barsA,
      pattern: patA,
      endBucket: endBucketA,
      barOnsets: rA.barOnsets,
    }

    themes.set(r, {
      harmony: h,
      cls,
      baseCenter: center,
      targetPeak,
      air: baseAir,
      baseDensity: meanD,
      question,
      answer,
      pickupToAnswer,
      pickupToQuestion,
    })
  }

  function varyPhrase(
    base: PhraseData,
    theme: RoleTheme,
    mode: ReturnMode,
    isAnswer: boolean,
    isHook: boolean,
    lift: number,
    densityDelta: number,
    leavePickupRoom: boolean,
  ): PhraseData {
    if (mode === 'exact') return base
    const { harmony: h, cls, baseCenter, targetPeak, air } = theme
    const center = Math.max(leadRange.low + 5, Math.min(leadRange.high - 5, baseCenter + lift))
    const barCenter = makeBarCenter(center, targetPeak, isHook ? 'hook' : 'verse')
    const adjAir = air - densityDelta * 0.14
    const minNotes = isHook ? 14 : 12
    const maxNotes = isHook ? 17 : 16

    if (mode === 'tail-rhy' || mode === 'half-rhy') {
      const keepCut = mode === 'tail-rhy' ? 48 : 32
      const keepLine = sliceLine(base.line, 0, keepCut)
      const avoid = new Map<number, number>()
      for (let i = 0; i < base.line.ticks.length; i++) {
        if (base.line.ticks[i] >= keepCut) avoid.set(base.line.ticks[i], base.line.pitches[i])
      }
      const end = sampleEndDegree(cls, isAnswer, h[3])
      const line = write(
        h,
        base.line.ticks,
        {
          low: leadRange.low,
          high: leadRange.high,
          barCenter,
          targetPeak,
          isHook,
          isAnswer,
          targetEndDeg: end.deg,
          requireEndChordTone: end.chordTone,
          keep: keepLine,
          avoid,
        },
        10,
      )
      const realized = realizePhrase(h, line, cls, base.endBucket, leadRange, leavePickupRoom)
      // Preserve exact durations on kept bars so identical bars stay bit-for-bit identical.
      const keepBarCount = mode === 'tail-rhy' ? 3 : 2
      for (let b = 0; b < keepBarCount; b++) realized[b] = cloneThemes([base.bars[b]])[0]
      return {
        line,
        bars: realized,
        pattern: base.pattern,
        endBucket: base.endBucket,
        barOnsets: base.barOnsets,
      }
    }

    const endBucket = sampleEndBucket(cls)
    const startKind: 'b1' | 'after' = (base.barOnsets[0][0] ?? 0) === 0 ? 'b1' : 'after'
    let lockedBars: (number[] | undefined)[] | undefined
    let diffBars: (number[] | undefined)[]
    let pattern: string
    let keepBarCount: number

    if (mode === 'tail-diff') {
      keepBarCount = 3
      lockedBars = [base.barOnsets[0], base.barOnsets[1], base.barOnsets[2], undefined]
      diffBars = [undefined, undefined, undefined, base.barOnsets[3]]
      pattern = base.pattern.slice(0, 3) + 'd'
    } else if (mode === 'half-diff') {
      keepBarCount = 2
      lockedBars = [base.barOnsets[0], base.barOnsets[1], undefined, undefined]
      diffBars = [undefined, undefined, base.barOnsets[2], base.barOnsets[3]]
      pattern = samplePattern(cls, sameOnsets(base.barOnsets[0], base.barOnsets[1]) ? 'same' : 'diff')
      if (pattern[3] === 'b' || pattern[3] === 'a') pattern = 'abcd'
    } else {
      keepBarCount = 0
      lockedBars = undefined
      diffBars = [base.barOnsets[0], base.barOnsets[1], base.barOnsets[2], base.barOnsets[3]]
      pattern = samplePattern(cls)
    }

    const r = buildRhythm({
      pattern,
      startKind: mode === 'full-diff' ? (random() < 0.65 ? 'b1' : 'after') : startKind,
      endBucket,
      air: adjAir,
      minNotes,
      maxNotes,
      leavePickupRoom,
      lockedBars,
      diffBars,
    })
    const keepLine = keepBarCount > 0 ? sliceLine(base.line, 0, keepBarCount * 16) : undefined
    const end = sampleEndDegree(cls, isAnswer, h[3])
    const line = write(
      h,
      r.ticks,
      {
        low: leadRange.low,
        high: leadRange.high,
        barCenter,
        targetPeak,
        isHook,
        isAnswer,
        targetEndDeg: end.deg,
        requireEndChordTone: end.chordTone,
        keep: keepLine,
        echo: keepBarCount === 0 ? sliceLine(base.line, 0, 16) : undefined,
      },
      10,
    )
    const realized = realizePhrase(h, line, cls, endBucket, leadRange, leavePickupRoom)
    for (let b = 0; b < keepBarCount; b++) realized[b] = cloneThemes([base.bars[b]])[0]
    return { line, bars: realized, pattern, endBucket, barOnsets: r.barOnsets }
  }

  // Decide returning variation once per (role, occurrence >= 1).
  const occurrenceCache = new Map<string, { question: PhraseData; answer: PhraseData }>()
  function getOccurrence(u: LofiUnit): { question: PhraseData; answer: PhraseData } {
    const theme = themes.get(u.role)!
    if (u.occurrence === 0) return { question: theme.question, answer: theme.answer }
    const key = `${u.role}:${u.occurrence}`
    const cached = occurrenceCache.get(key)
    if (cached) return cached

    const isLastHook = u.hook && u.lastOccurrence
    const mode: ReturnMode = isLastHook
      ? weightedKey({
          exact: 0.27,
          'tail-rhy': 0.17,
          'half-rhy': 0.13,
          'tail-diff': 0.12,
          'half-diff': 0.16,
          'full-diff': 0.15,
        })
      : weightedKey({
          exact: 0.42,
          'tail-rhy': 0.13,
          'half-rhy': 0.08,
          'tail-diff': 0.11,
          'half-diff': 0.14,
          'full-diff': 0.12,
        })
    const occUnits = plan.units.filter((x) => x.role === u.role && x.occurrence === u.occurrence)
    const meanD = occUnits.reduce((s, x) => s + x.density, 0) / Math.max(1, occUnits.length)
    const densityDelta = meanD - theme.baseDensity
    const lift = isLastHook && mode !== 'exact' ? pick([1, 1.5, 2]) : 0
    const needsQ = occUnits.some((x) => !(x.run % 2 === 1 || x.run === x.runLength - 1))
    const q = needsQ
      ? varyPhrase(theme.question, theme, mode, false, u.hook, lift, densityDelta, theme.pickupToAnswer)
      : theme.question
    const a = varyPhrase(theme.answer, theme, mode, true, u.hook, lift, densityDelta, theme.pickupToQuestion)
    const pair = { question: q, answer: a }
    occurrenceCache.set(key, pair)
    return pair
  }

  // Build sparse intro/outro fragment from a melodic theme's opening phrase.
  function sparseFragment(
    src: Theme[],
    targetRange: VoiceRange,
    isOutro: boolean,
    isLastSongUnit: boolean,
    run: number,
    runLength: number,
  ): Theme[] {
    const adapted = fitVoice(src, targetRange)
    return adapted.map((bar, b) => {
      if (isOutro && isLastSongUnit && b === 3) return { ...bar, phrase: [] as Phrase }
      const notes = bar.phrase
      if (!notes.length) return { ...bar, phrase: [] as Phrase }
      const maxKeep =
        b === 3 ? 1 : runLength >= 2 && run > 0 ? 2 : b === 0 ? 2 : isOutro && b === 2 ? 1 : pick([1, 2])
      // Keep the opening note and, when keeping 2, the longest/latest accented note.
      const picked: Note[] = [notes[0].slice() as Note]
      if (maxKeep >= 2 && notes.length >= 2) {
        let best = notes[1]
        for (let k = 1; k < notes.length; k++) {
          if (notes[k][2] > best[2] || (notes[k][2] === best[2] && notes[k][0] >= 6)) best = notes[k]
        }
        picked.push(best.slice() as Note)
      }
      if (b === 3 && !isOutro && run === 0 && random() < 0.35) {
        return { ...bar, phrase: [] as Phrase }
      }
      if (b === 2 || b === 3) {
        const last = picked.at(-1)!
        last[2] = Math.min(16 - last[0], Math.max(last[2], pick([6, 8, 10])))
      }
      return { ...bar, phrase: sanitizePhrase(picked, targetRange) }
    })
  }

  // Build interlude (x) units per occurrence: either an instrumental line of its own
  // or a decorated version of the preceding melodic theme.
  const interludeCache = new Map<number, Theme[][]>()
  function getInterlude(u: LofiUnit, prevMelodicRole: Role | undefined): Theme[] {
    const cached = interludeCache.get(u.occurrence)
    if (cached) return cloneThemes(cached[Math.min(u.run, cached.length - 1)])

    const occUnits = plan.units.filter((x) => x.role === 'x' && x.occurrence === u.occurrence)
    const range = voiceRange(voiceFor(u))
    const decorate = prevMelodicRole !== undefined && random() < 0.48
    const result: Theme[][] = []

    if (decorate) {
      const prevTheme = themes.get(prevMelodicRole!)!
      const h = prevTheme.harmony
      const needed = Math.min(2, occUnits.length)
      for (let k = 0; k < needed; k++) {
        const src = k === 0 ? prevTheme.question : prevTheme.answer
        const adapted = fitVoice(src.bars, range)
        const adaptedTicks = adapted.flatMap((b, bi) => b.phrase.map((n) => bi * 16 + n[0]))
        const adaptedPitches = adapted.flatMap((b) => b.phrase.map((n) => n[1]))
        const adaptedLine: Line = { ticks: adaptedTicks, pitches: adaptedPitches }
        const keepLine = sliceLine(adaptedLine, 0, 16)
        const avoid = new Map<number, number>()
        for (let i = 0; i < adaptedTicks.length; i++) {
          if (adaptedTicks[i] >= 16) avoid.set(adaptedTicks[i], adaptedPitches[i])
        }
        const barCenter = makeBarCenter(range.center, 1, 'bridge')
        const end = sampleEndDegree('verse', k === needed - 1, h[3])
        const line = write(
          h,
          adaptedTicks.length ? adaptedTicks : [0, 6, 16, 22, 32, 38, 48],
          {
            low: range.low,
            high: range.high,
            barCenter,
            targetPeak: 1,
            isHook: false,
            isAnswer: k === needed - 1,
            targetEndDeg: end.deg,
            requireEndChordTone: end.chordTone,
            keep: keepLine,
            echo: keepLine,
            avoid,
          },
          8,
        )
        result.push(realizePhrase(h, line, 'verse', src.endBucket, range))
      }
    } else {
      const h = roleHarmony[plan.hookRole]!
      const needed = Math.min(2, occUnits.length)
      const meanD = occUnits.reduce((s, x) => s + x.density, 0) / Math.max(1, occUnits.length)
      const xAir = 0.25 - (meanD - 1) * 0.15
      const barCenter = makeBarCenter(range.center, 1, 'bridge')
      let prevLine: Line | undefined
      let prevOnsets: number[][] | undefined
      for (let k = 0; k < needed; k++) {
        const endBucket = sampleEndBucket('verse')
        const pat = k === 0 ? samplePattern('verse') : 'abcd'
        const r = buildRhythm({
          pattern: pat,
          startKind: random() < 0.6 ? 'b1' : 'after',
          endBucket,
          air: xAir,
          minNotes: 9,
          maxNotes: 13,
          lockedBars: k === 1 && prevOnsets ? [prevOnsets[0], undefined, undefined, undefined] : undefined,
        })
        const end = sampleEndDegree('verse', k === needed - 1, h[3])
        const line = write(
          h,
          r.ticks,
          {
            low: range.low,
            high: range.high,
            barCenter,
            targetPeak: 1,
            isHook: false,
            isAnswer: k === needed - 1,
            targetEndDeg: end.deg,
            requireEndChordTone: end.chordTone,
            keep: k === 1 && prevLine ? sliceLine(prevLine, 0, 16) : undefined,
          },
          8,
        )
        prevLine = line
        prevOnsets = r.barOnsets
        result.push(realizePhrase(h, line, 'verse', endBucket, range))
      }
    }

    interludeCache.set(u.occurrence, result)
    return cloneThemes(result[Math.min(u.run, result.length - 1)])
  }

  // Decide which melodic theme intro & outro quote (matched to its harmony).
  const introSourceRole: Role = plan.verseRole && random() < 0.55 ? plan.verseRole : plan.hookRole
  const outroSourceRole: Role = plan.verseRole && random() < 0.35 ? plan.verseRole : plan.hookRole

  // Assemble all 4-bar units in blueprint order.
  const unitThemes: Theme[][] = []
  let lastMelodicRole: Role | undefined

  for (let i = 0; i < plan.units.length; i++) {
    const u = plan.units[i]
    const isLastSongUnit = i === plan.units.length - 1

    if (u.voices === 0) {
      const h =
        roleHarmony[u.role] ??
        roleHarmony[u.role === 'x' ? plan.hookRole : (plan.verseRole ?? plan.hookRole)]!
      unitThemes.push(h.map((bar) => ({ ...bar, phrase: [] })))
      continue
    }

    if (isMelodicRole(u.role)) {
      lastMelodicRole = u.role
      const pair = getOccurrence(u)
      const isAnswer = u.run % 2 === 1 || u.run === u.runLength - 1
      const chosen = isAnswer ? pair.answer : pair.question
      const targetVoice = voiceFor(u)
      const bars =
        targetVoice === palette.lead
          ? cloneThemes(chosen.bars)
          : fitVoice(chosen.bars, voiceRange(targetVoice))
      unitThemes.push(bars)
    } else if (u.role === 'i' || u.role === 'o') {
      const srcRole = u.role === 'i' ? introSourceRole : outroSourceRole
      const srcTheme = themes.get(srcRole)!
      const srcBars = u.run % 2 === 0 ? srcTheme.question.bars : srcTheme.answer.bars
      unitThemes.push(
        sparseFragment(srcBars, voiceRange(voiceFor(u)), u.role === 'o', isLastSongUnit, u.run, u.runLength),
      )
    } else {
      // 'x' interlude
      unitThemes.push(getInterlude(u, lastMelodicRole))
    }
  }

  // Add theme-consistent pickups into consecutive units of the same melodic run.
  for (let i = 1; i < plan.units.length; i++) {
    const prev = plan.units[i - 1]
    const cur = plan.units[i]
    if (!isMelodicRole(cur.role) || prev.role !== cur.role || prev.voices === 0 || cur.voices === 0) continue
    const theme = themes.get(cur.role)!
    const curIsAnswer = cur.run % 2 === 1 || cur.run === cur.runLength - 1
    const wantPickup = curIsAnswer ? theme.pickupToAnswer : theme.pickupToQuestion
    if (!wantPickup) continue
    addPickup(unitThemes[i - 1], unitThemes[i], voiceRange(voiceFor(prev)))
  }

  // Give the tenor sax room to breathe: break long continuous runs and leave an
  // eighth-note breath at phrase endings (or just before a pickup) without
  // moving any onsets or spending RNG draws.
  for (let i = 0; i < plan.units.length; i++) {
    const u = plan.units[i]
    if (u.voices === 0 || voiceFor(u) !== 'tenor') continue
    const bars = unitThemes[i]
    const notes: { tick: number; note: Note }[] = []
    for (let b = 0; b < 4; b++) {
      for (const note of bars[b].phrase) notes.push({ tick: b * 16 + note[0], note })
    }
    if (!notes.length) continue
    // Leave a breath before the next tenor unit when the phrase runs to the barline.
    const nextUnit = plan.units[i + 1]
    const nextTenor = nextUnit && nextUnit.voices !== 0 && voiceFor(nextUnit) === 'tenor'
    const nextStart = nextTenor ? (unitThemes[i + 1][0].phrase[0]?.[0] ?? 16) : 16
    if (nextStart < 2) {
      const bar3 = bars[3].phrase
      const pickupIdx = bar3.findIndex((n) => n[0] >= 12)
      if (pickupIdx > 0) {
        const before = bar3[pickupIdx - 1]
        const gap = bar3[pickupIdx][0] - (before[0] + before[2])
        if (gap < 2 && before[2] >= 3) before[2] = Math.max(1, bar3[pickupIdx][0] - 2 - before[0])
      } else if (pickupIdx < 0 && bar3.length) {
        const last = bar3.at(-1)!
        if (last[0] + last[2] > 14 && last[2] >= 3) last[2] = Math.max(2, 14 - last[0])
      }
    }
    // Break any uninterrupted run longer than six beats on a held note.
    let runStart = notes[0].tick
    let runEnd = notes[0].tick + notes[0].note[2]
    for (let k = 0; k < notes.length; k++) {
      const { tick, note } = notes[k]
      const end = tick + note[2]
      if (k > 0 && tick - runEnd >= 2) runStart = tick
      runEnd = Math.max(runEnd, end)
      const nextTick = k + 1 < notes.length ? notes[k + 1].tick : 64 + nextStart
      const gapAfter = nextTick - end
      if (gapAfter >= 2) {
        runStart = nextTick
        runEnd = nextTick
        continue
      }
      const runLen = runEnd - runStart
      if ((runLen >= 22 && note[2] >= 4) || (runLen >= 28 && note[2] >= 3)) {
        const trim = 2 - gapAfter
        if (note[2] - trim >= 2 || (runLen >= 28 && note[2] - trim >= 1)) {
          note[2] -= trim
          runStart = nextTick
          runEnd = nextTick
        }
      }
    }
  }

  return unitThemes
}
