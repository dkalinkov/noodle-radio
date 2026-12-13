export type StationId = 0 | 1 | 2 | 3 | 4 | 5
export interface RecordId {
  channel: StationId
  seed: number
}

export interface Mixtape {
  name: string
  tracks: RecordId[]
}

export interface SongInfo extends RecordId {
  title: string
  key: string
  tempo: number
  groove: number
}

export interface Identity extends SongInfo {
  opening: number
}

// The length is in seconds. UTC timestamps and bar offsets count 32 kHz frames.
export interface Track extends Identity {
  duration: number
  utc?: number
  tapeIndex?: number
}

export interface BroadcastSlot extends SongInfo {
  frames: number
  start: number
  end: number
}

export interface BarPosition {
  index: number
  frames: number
  name: string
  offset: number
}
