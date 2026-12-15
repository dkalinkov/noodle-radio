import type { BandMix, EditPoint } from './band.js'
import type { BarPosition, RecordId, StationId, Track } from './music.js'

export type BankName = 'notes' | 'keys' | 'touch' | 'dust'
export interface LoadBank {
  bank: BankName
  samples: Float32Array<ArrayBuffer>
}

// A new selection starts a generation. Subsequent requests need only its ID.
export interface NextBar {
  id: number
  low?: boolean
}
export interface Tune extends NextBar {
  ch: StationId
  seed: number
  skip?: boolean
  liveFrame?: number
  mix?: BandMix
  after?: EditPoint
  tape?: { tracks: RecordId[]; index: number }
}
export type RenderRequest = NextBar | Tune
export type WorkerRequest = LoadBank | RenderRequest

export interface AudioBlock {
  left: Float32Array<ArrayBuffer>
  right: Float32Array<ArrayBuffer>
  track: Track | null
  bar: BarPosition
}
export interface RenderedBar extends AudioBlock {
  id: number
  light: boolean
  conserve: boolean
  ms: number
}
