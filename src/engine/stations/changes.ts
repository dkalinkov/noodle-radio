import type { Identity } from '../../shared/music.js'
import type { PickOne } from '../../shared/song.js'
import changes from '../../../assets/models/changes.json'

// Four-bar loops counted from soul, jazz and R&B songs, most common first.
// The opening picks the mode and a share of the loops, so the song that
// follows always starts from different changes.
const minorOpenings = [2, 5, 6]
function loopGroup(minor: boolean) {
  return changes.lofi[+minor].map(([chart, count]) => ({ chart: String(chart), count: Number(count) }))
}
// Common loops come up more often, without crowding out the rare ones.
function pickLoop(list: { chart: string; count: number }[], pick: PickOne) {
  return pick(list.flatMap((x) => Array<string>(Math.round(2 * x.count ** 0.6)).fill(x.chart)))
}
export function loops(meta: Identity, pick: PickOne) {
  const minor = minorOpenings.includes(meta.opening)
  const group = loopGroup(minor)
  const openings = [0, 1, 2, 3, 4, 5, 6, 7].filter((n) => minorOpenings.includes(n) === minor)
  const share = openings.indexOf(meta.opening)
  const first = pickLoop(
    group.filter((_, i) => i % openings.length === share),
    pick,
  )
  const a = first.split(' ')
  const second = pickLoop(
    group.filter(({ chart }) => {
      const b = chart.split(' ')
      return b[0] !== a[0] && b[0] !== a[3] && b[3] !== a[0]
    }),
    pick,
  )
  return { minor, charts: [first, second] }
}
export function extraLoop(minor: boolean, used: Set<string>, pick: PickOne): string {
  return pickLoop(
    loopGroup(minor).filter((x) => !used.has(x.chart)),
    pick,
  )
}
