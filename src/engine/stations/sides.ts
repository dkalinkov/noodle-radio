import type { ProducedScore, ProducedBar, Theme, Voice } from '../score.js'
import type { Identity } from '../../shared/music.js'
import * as Tonal from 'tonal'
import records from '../../../assets/models/records.json'
import drumming from '../../../assets/models/drumming.json'
import { dice, songGroups, overlapFrames } from '../../shared/song.js'
import { SR } from '../../shared/stations.js'
import { harmony } from '../composition/harmony.js'
import { themes } from '../composition/melody.js'

// Four-bar themes written against the changes in C. Timing in sixteenths,
// MIDI pitch and length. Gaps are part of the phrase.
const performers = [
  [1049, 1103, 851, 574],
  [4, 877, 3, 6],
  [13, 490, 1080, 40],
]
export function makeSide(meta: Identity): ProducedScore {
  const { random, pick } = dice(meta.seed ^ 0xb2ea84)
  const { channel, tempo, key, opening, groove } = meta
  const side = channel - 3,
    fast = side === 2,
    slow = side === 1,
    crate = records[side]
  // A & B must belong to the same mode so the sampled phrases sit together.
  const minor = (x: string[]) => /^(Im9|bVImaj9)/.test(x[0])
  const A = crate[opening],
    B = pick(crate.filter((x) => x !== A && (fast || minor(x) === minor(A))))
  const transpose = ((Tonal.Note.chroma(key)! + 5) % 12) - 5
  function band([chart, line]: string[]): Theme[] {
    const notes = line.split(',').map((s) => s.trim().split(' ').map(Number))
    return harmony(key, chart).map((changes, i) => ({
      ...changes,
      phrase: notes
        .filter(([s]) => Math.floor(s / 16) === i)
        .map(([s, n, len]) => [s % 16, n + transpose, len]),
    }))
  }
  const tape = themes(meta, [band(A), band(B)])
  const count = songGroups(channel, tempo, pick)
  const form = ['intro', 'verse', 'hook']
  const sections = fast
    ? ['groove', 'build', 'drop', 'verse', 'hook', 'break', 'groove', 'drop']
    : ['verse', 'bridge', 'hook', 'break', 'verse', 'hook', 'bridge', 'groove']
  let at = pick(fast ? [0, 1, 3, 5] : [0, 1, 3, 6])
  while (form.length < count - 3) {
    const next = sections[at++ % sections.length]
    if (next !== form.at(-1)) form.push(next)
  }
  if (fast && form.at(-1) === 'build') form[form.length - 1] = 'groove'
  if (!fast && form.at(-1) === 'break') form[form.length - 1] = 'bridge'
  form.push(fast ? 'build' : 'break', fast ? 'drop' : 'hook', 'outro')
  const main: Voice = slow ? 'pianet' : fast ? 'wurli' : pick(['pianet', 'wurli', 'piano'])
  const leadChoice: Voice = fast
    ? pick(['guitar', 'wurli', 'clav'])
    : slow
      ? pick(['tenor', 'pianet', 'guitar'])
      : pick(['guitar', 'piano', 'wurli'])
  const lead = !fast && (leadChoice === main || (!slow && meta.seed % 4 === 0)) ? 'vibes' : leadChoice
  const bars: ProducedBar[] = []
  let frames = 0
  for (const [section, name] of form.entries()) {
    for (let i = 0; i < 8; i++) {
      const j = bars.length,
        final = j === count * 8 - 1
      const slice =
        name === 'bridge' ||
        name === 'break' ||
        name === 'build' ||
        (name === 'hook' && i >= 4) ||
        (name === 'outro' && i < 4)
          ? 1
          : 0
      const variation =
        (name === 'bridge' && i >= 4) || (name === 'build' && section > 4)
          ? 2
          : (name === 'verse' && section > 1 && i >= 4) ||
              (name === 'drop' && i >= 4) ||
              (name === 'groove' && i >= 4)
            ? 3
            : slice
      const track = tape[variation][final ? 0 : i % 4]
      const response = i >= 4 && (name === 'verse' || name === 'groove' || name === 'drop')
      // Strip the lead line away in the break. The verse answers its first
      // four bars with a shorter version, leaving room for the rhythm section.
      const sparse =
        (name === 'intro' && i < 2) ||
        (name === 'groove' && i < 4) ||
        name === 'break' ||
        (name === 'outro' && i >= 4)
      const quote = track.phrase.filter(([s, n, len], k) => {
        if (final) return false
        if (sparse) return (i === 0 || i === 4) && k < 2
        if (response && i === 7) return k === 0 || s < 7
        if (response && name === 'verse') return k === 0 || len > (fast ? 1 : 3)
        if (name === 'build') return i >= 4 && s < 9
        return true
      })
      const end = Math.round(((j + 1) * SR * 240) / tempo)
      const solo = name === 'bridge' || (name === 'verse' && section > 1 && i >= 4)
      const front = solo ? (fast ? 'guitar' : lead === 'vibes' ? 'piano' : 'vibes') : lead
      bars.push({
        ...track,
        lead: front,
        phrase: quote,
        frames: end - frames,
        name,
        index: i,
        section,
        final,
      })
      frames = end
    }
  }
  const fade = overlapFrames(channel, tempo)
  const duration = (frames - fade) / SR
  const patterns: Record<number, number[][][]> = drumming
  const drums = patterns[performers[side][groove]]
  return {
    meta: { ...meta, duration },
    bars,
    form,
    fade,
    side,
    main,
    lead,
    drums,
    offset: pick([0, 4, 8]),
    swing: random(),
    hue: random(),
  }
}
