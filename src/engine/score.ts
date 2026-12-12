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
export interface ProducedBar extends Bar {
  section: number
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
