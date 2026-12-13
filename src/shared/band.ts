// Each bit of a row is an eighth note, starting with beat one at bit zero.
export interface Beat {
  kick: number
  snare: number
  hat: number
}

type SharedVoice = 'piano' | 'wurli' | 'guitar' | 'clav'

// An omitted part follows the score, including its changes of instrument.
export interface BandMix {
  lead?: SharedVoice | 'vibes' | 'tenor' | 'off'
  chords?: SharedVoice | 'pianet' | 'off'
  bass?: 'bass' | 'upright' | 'off'
  drums?: Beat | 'off'
}

export interface EditPoint {
  index: number
  mix: BandMix
}

// Toggling a part twice before a downbeat should cancel the pending edit.
export function sameMix(a: BandMix, b: BandMix) {
  if (a === b) return true
  if (a.lead !== b.lead || a.chords !== b.chords || a.bass !== b.bass) return false
  const x = a.drums,
    y = b.drums
  return (
    x === y ||
    (typeof x === 'object' &&
      typeof y === 'object' &&
      x.kick === y.kick &&
      x.snare === y.snare &&
      x.hat === y.hat)
  )
}
