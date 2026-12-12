import type { SongInfo, StationId } from './music.js'
import { channels, SR } from './stations.js'

export type PickOne = <T>(choices: readonly T[]) => T

// A seed fixes the score, instrumental gestures and track ID, so a replay is exact.
export function dice(seed: number) {
  let state = seed >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let z = state
    z = Math.imul(z ^ (z >>> 15), z | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
  const pick: PickOne = (a) => a[Math.floor(random() * a.length)]
  // Skip a known number of draws without synthesizing the intervening samples.
  const advance = (n: number) => (state = (state + Math.imul(n, 0x6d2b79f5)) >>> 0)
  return { random, pick, advance }
}
const names = [
  [
    'Paper Coral Yuzu Summer Clear Peach Lemon Mango Honey Slow Soda Palm April Ocean Mint Pink Blue Gold Sunday Cherry',
    'Sky Tide Taxi Arcade Beach Drive Soda Pier Letter Radio Rain Hearts Ferry Waves Film Lane Motel Hour Pool Bay',
  ],
  [
    'Chili Vinyl Miso Hot Lucky Spice Silk Late Neon Brass Red Green Tokyo Lime Sweet Ginger Yuzu Tiny Tiger Extra',
    'Club Shift Alley Rush Street Jam Step Steam Line Booth Funk Kick Bounce Shoes Groove Taxi Break Heat Market Walk',
  ],
  [
    'Soft Velvet Blue Quiet Smoke Rain Silver Winter Low Empty Distant Last Warm Pale Autumn Tokyo Half Lunar Slow After',
    'Hours Train Moon Seat Glass Snow River Song Light Mist Room Bridge Coffee Letter Waltz Rain Bell West Hotel Sky',
  ],
  [
    'Window Rain Sunday Paper Study Warm Quiet Sketch Dusty Coffee Blue Sleepy Late Pocket Sidewalk Little',
    'Seat Notes Pages Light Steam Tape Bus Break Beats Steps Keys Tea Ink Chords Porch Radio',
  ],
  [
    'Plaza Pastel Mirror Violet Hazy Palm Marble Glass Soft Coral Sunset Neon Distant Crystal Hotel Ocean',
    'Mall Floor VHS Wave Lobby Dreams Tower Echo Pool Club Beach Drift Air Suite Memory Drive',
  ],
  [
    'Acid Heat Vinyl Power Turbo Club Rubber Metro Chrome Sonic Pulse Fast Electric Rhythm Jet Disco',
    'Cut Hook System Bass Mode Rush Switch Circuit Lane Track Fever Break Bounce Lift Drive Funk',
  ],
]
export function songInfo(channel: StationId, seed: number, { pick, random } = dice(seed)): SongInfo {
  const [min, max] = channels[channel].bpm,
    [a, b] = names[channel]
  const first = pick(a.split(' ')),
    last = pick(b.split(' ').filter((x) => x !== first))
  const key = pick(['C', 'F', 'Bb', 'Eb', 'Ab', 'G', 'D', 'A', 'E', 'Db', 'B', 'Gb'])
  const tempo = min + Math.floor(random() * (max - min + 1))
  const groove = Math.floor(random() * 4)
  return { seed, channel, title: first + ' ' + last, key, tempo, groove }
}

// Length in eight-bar groups, counting the two four-bar bookends as one.
export function songGroups(channel: StationId, tempo: number, pick: PickOne) {
  const side = channel >= 3
  const counts = Array.from({ length: side ? 18 : 15 }, (_, i) => i + (side ? 6 : 7)).filter((n) => {
    const seconds = (n * 1920) / tempo
    return seconds > 185 && seconds < (side ? 298 : 297)
  })
  return pick(counts)
}
export function overlapFrames(channel: StationId, tempo: number) {
  return Math.round(SR * (channel === 5 ? 120 / tempo : Math.min(channel < 3 ? 1.95 : 2.2, 150 / tempo)))
}
