import type { Theme } from '../score.js'
import type { Identity } from '../../shared/music.js'
import trio from '../../../assets/models/trio.json'
import { dice } from '../../shared/song.js'

// Plan a whole four-bar arc before assigning it to the player. A remembered
// rhythm makes the reprise recognizable even when the harmony moves.
export function themes(meta: Identity, originals: Theme[][]) {
  const rng = dice(meta.seed ^ 0x261ae22)
  const { pick, random } = rng
  const club = meta.channel === 5,
    vapor = meta.channel === 4
  const bend = pick([-1, 1, 1, 1])
  const lift = pick([-3, -2, 0, 1, 2, 4])
  const center = club ? 66 : 71
  function write(score: Theme[], partner: Theme[], alt: boolean) {
    const bars: Theme[] = score.map((b) => ({ ...b, phrase: [] }))
    const events = []
    const change = pick([0, 1, 2])
    const shift = pick([-1, -1, 1, 2])
    const borrow = pick([1, 2, 3])
    const start = score[0].phrase[0][1]
    for (const [i, b] of score.entries()) {
      const source = i === borrow ? partner[i].phrase : b.phrase
      const copy = source.map(([t, p, d]) => [t, p, d])
      // Keep a space for a breath, or anticipate an accent by a sixteenth.
      if (i === change || i === 3) {
        const which = pick(copy.map((x, k) => k))
        const entry = copy[which]
        const a = copy[which - 1],
          z = copy[which + 1]
        entry[0] = Math.max(a ? a[0] + 1 : 0, Math.min((z ? z[0] : 16) - 1, entry[0] + shift))
      }
      if (i % 2 && copy.length > 2 && random() < 0.58) copy.splice(copy.length - 2, 1)
      if (!vapor && i === 2 && random() < 0.6) {
        const a = copy.findIndex(([t, p, len]) => len >= 3)
        if (a >= 0) {
          const [t, p, d] = copy[a]
          copy[a][2] = d - 1
          if (t + d <= (copy[a + 1]?.[0] ?? 16)) copy.splice(a + 1, 0, [t + d - 1, p + 2, 1])
        }
      }
      for (const [k, [t, p, d]] of copy.entries()) {
        const len = Math.min(d, (copy[k + 1]?.[0] ?? 16) - t)
        events.push({ i, t, len, p, k, accent: k === 0 || len >= (club ? 2 : 4) })
      }
    }
    const shape = alt ? 1 : bend
    const tonic = center + lift + (alt ? -1 : 0)
    const head = pick([-3, 0, 2, 4])
    let paths: { cost: number, pitches: number[] }[] = [{ cost: 0, pitches: [] }]
    for (const [j, ev] of events.entries()) {
      const b = score[ev.i]
      const target = tonic + shape * (ev.p - start) * 0.68 + head * (1 - j / events.length)
      const limit = club ? [56, 77] : [59, 81]
      const answers = []
      for (let n = limit[0]; n <= limit[1]; n++) {
        const pc = n % 12
        const core = [0, b.third, b.fifth].includes((pc + 12 - b.home) % 12)
        if (!b.tones.includes(pc)) continue
        const end = j === events.length - 1
        const penalty =
          Math.abs(n - target) * 0.205 +
          Math.abs(n - center) * 0.062 +
          (core ? 0 : end ? 0.86 : ev.accent ? 0.34 : 0.07)
        const taste = -Math.log(-Math.log(0.0001 + 0.9998 * random())) * 0.64
        for (const path of paths) {
          const seq = path.pitches
          const prev = seq[seq.length - 1],
            d = n - prev
          if (j && Math.abs(d) > 9) continue
          const a = prev - seq[seq.length - 2],
            c = seq[seq.length - 2] - seq[seq.length - 3]
          if (j >= 2 && Math.abs(d) > 5 && Math.abs(a) > 4) continue
          const learned = j >= 3 ? trio.cost[c + 9][a + 9][d + 9] / 16 : 0
          let cost = path.cost + penalty - taste + learned * (club ? 0.28 : 0.47)
          if (j) {
            const desired = shape * Math.sign(ev.p - events[j - 1].p)
            cost += Math.abs(d) * 0.047 + (Math.sign(d) === desired ? 0 : 0.46)
            if (d === 0) cost += club ? 0.18 : 0.95
            if (d === 0 && a === 0) cost += 3
            if (j > 2 && a === d && a === c) cost += 1.8
            if (ev.i === 2 && ev.k === 0) cost += Math.min(4, Math.abs(n - seq[0])) * 0.21
            if (end) cost += Math.abs(n - seq[0]) * 0.086
          }
          answers.push({ cost, pitches: seq.concat(n) })
        }
      }
      answers.sort((a, b) => a.cost - b.cost)
      const seen = new Set()
      paths = []
      for (const result of answers) {
        const token = result.pitches.slice(-2).join('/')
        if (seen.has(token)) continue
        seen.add(token)
        paths.push(result)
        if (paths.length === 12) break
      }
      if (!paths.length) throw Error('Empty melodic path')
    }
    const best = paths[0].pitches
    events.forEach(({ i, t, len }, j) => bars[i].phrase.push([t, best[j], len]))
    return bars
  }
  const a = write(originals[0], originals[1], false)
  const b = write(originals[1], originals[0], true)
  // A different answer for the middle eight and a variation for later verses.
  const c = write(originals[1], a, false)
  const reprise = write(originals[0], b, true)
  return [a, b, c, reprise]
}
