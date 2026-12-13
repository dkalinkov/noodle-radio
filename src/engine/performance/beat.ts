import type { Beat } from '../../shared/band.js'
import type { StationId } from '../../shared/music.js'
import { dice } from '../../shared/song.js'

// Keep the station's swing. Lean on the downbeat and play the backbeat a
// little late. A separate seed keeps the rest of the band playing its score.
export function playBeat(
  beat: Beat,
  channel: StationId,
  seed: number,
  time: (sixteenth: number) => number,
  hit: (name: keyof Beat, at: number, level: number, pan: number, tuning: number) => void,
) {
  const { random } = dice(seed)
  const club = channel === 5
  const tuning = [0, -1, -0.5, -2.5, -4, 1][channel]
  for (let i = 0; i < 8; i++) {
    const at = time(i * 2)
    const bit = 1 << i
    if (beat.kick & bit) hit('kick', at, i % 4 ? 0.48 : 0.64, 0, tuning)
    if (beat.snare & bit)
      hit('snare', at + (club ? 0.003 : 0.014 + random() * 0.008), i % 4 === 2 ? 0.4 : 0.29, -0.1, tuning)
    if (beat.hat & bit)
      hit(
        'hat',
        at + (random() - 0.5) * 0.009,
        (i % 2 ? 0.064 : 0.095) * (0.9 + random() * 0.2),
        0.26,
        tuning,
      )
  }
}
