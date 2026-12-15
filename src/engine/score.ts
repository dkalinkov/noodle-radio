import type { Track } from '../shared/music.js'
import type { BankName } from '../shared/messages.js'
import type { cues } from './instruments/samples.js'

export type Note = [sixteenth: number, midi: number, duration: number]
export type Phrase = Note[]
export type Voice = keyof typeof cues | 'clav'
export interface Harmony {
  symbol: string
  root: number
  third: number
  fifth: number
  chord: number[]
  tones: number[]
  home: number
}
export interface Theme extends Harmony {
  phrase: Phrase
}
export interface Bar extends Theme {
  lead: Voice
  frames: number
  name: string
  index: number
  final: boolean
  expression?: number
  solo?: boolean
  refrain?: boolean
  down?: boolean
}
export interface AcousticBar extends Bar {
  sectionIndex: number
  repeat: number
  bridge: boolean
  strength: number
}
export type Role = 'i' | 'o' | 'x' | 'A' | 'B' | 'C' | 'D'
/**
 * Per-song Lo-fi instrument palette chosen once from the seed.
 *
 * `keys`, `lead` (`archtop`, `parlor`, `vibes`, `wurli`, `guitar`, `tenor`,
 * `nylon`, or `harmon`) and `bass` are always present. `second`, `pad` and
 * `comp` are optional colours, and `synth` sits out in roughly 15–20% of
 * songs; when `synth` is false, `pad` is forced on so intros, outros and quiet
 * interludes keep a sustained bed. Guitar voices (`archtop`, `guitar`,
 * `nylon`) never double up, horn voices (`tenor`, `harmon`) never double up,
 * and wind leads play without the synth shadow.
 */
export interface Palette {
  /** Chord instrument (`parlor`, `pianet`, `archtop`, or `nylon`). */
  keys: Voice
  /** Main melodic voice (`archtop`, `parlor`, `vibes`, `wurli`, `guitar`, `tenor`, `nylon`, or `harmon`). */
  lead: Voice
  /** Bass instrument: `upright` for straighter grooves, `bass` for more swing. */
  bass: 'upright' | 'bass'
  /** Optional second melodic voice (including `harp`; distinct from and non-clashing with `lead` and `keys`). */
  second?: Voice
  /** Whether the sustained pad plays (always true when `synth` is false). */
  pad: boolean
  /** Whether the Lo-fi synth plays (absent in ~15–20% of songs). */
  synth: boolean
  /**
   * The Lo-fi synth's tone for this song (used when `synth` is true): 0 opens
   * bright and closes mellow, 1 is warmer and rounder with a slower attack, 2
   * is a soft bell-like pluck with a short decay.
   */
  synthTone: 0 | 1 | 2
  /** Optional second chord instrument (including `nylon` and `harp`) joining at higher energy. */
  comp?: Voice
}
export interface ProducedBar extends Bar {
  section: number
  /** Blueprint role for this 4-bar unit: i intro, o outro, x interlude, A-D melodic themes. */
  role?: Role
  /** True when this bar's role is the blueprint's hook letter. */
  hook?: boolean
  /** Blueprint voice activity: 0 none, 1 main melody, 2 secondary voice, 3 both. */
  voices?: number
  /** Blueprint within-song accompaniment density tercile (0-2). */
  density?: number
  /** Blueprint within-song loudness tercile (0-2). */
  loud?: number
  /** 0-based index of this unit inside its run of consecutive same-role units. */
  run?: number
  /** Total number of 4-bar units in the current run. */
  runLength?: number
  /** 0-based occurrence index of this role's run in the song. */
  occurrence?: number
  /** True when this run is the last occurrence of this role in the song. */
  lastOccurrence?: boolean
  /** True when voices is 3 and the song's palette includes a second melodic voice. */
  counter?: boolean
}

interface Score {
  meta: Track
  form: string[]
  fade: number
  stretch?: number
}
export interface AcousticScore extends Score {
  bars: AcousticBar[]
  feel: number
  front: Voice
}
export interface ProducedScore extends Score {
  bars: ProducedBar[]
  side: number
  main: Voice
  lead: Voice
  palette?: Palette
  drums: number[][][]
  offset: number
  swing: number
  hue: number
}
export type Song = AcousticScore | ProducedScore

export type Stereo = [left: Float32Array<ArrayBuffer>, right: Float32Array<ArrayBuffer>]
export type Instruments = Record<BankName, Int16Array | Float32Array>
export interface Quality {
  light: boolean
}
export type Play<Bus> = (
  bus: Bus,
  name: Voice,
  at: number,
  pitch: number,
  length: number,
  level: number,
  pan: number,
  layer?: number,
  release?: number,
  bend?: number,
  detune?: number,
  shift?: number,
) => void
