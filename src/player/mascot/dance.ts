import type { StationName } from '../../shared/routes.js'
import { $ } from '../../shared/dom.js'
// The bowl carries the snapping arm, loose lead and front leg. The other
// sneaker pivots on the floor, so a dip reads as weight on the back foot.
export function dancer(art: HTMLElement) {
  const part = (selector: string) => $(selector, art)
  const bowl = part('.bowl'),
    heel = part('.heel'),
    kick = part('.kick'),
    snap = part('.snap'),
    spark = part('.spark'),
    cord = part('.cord'),
    notes = part('.notes')
  const rotate = (angle: number) => 'rotate(' + angle.toFixed(2) + 'deg)'
  const translate = (x: number, y: number) => 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) '
  function rest() {
    if (!bowl.style.transform) return
    art.classList.remove('dancing')
    for (const part of [bowl, heel, kick, snap, cord, spark, notes]) part.style.transform = ''
  }
  function move(station: StationName, beat: number, strength: number) {
    // Land just behind the drummer, then lift. The hand answers the downbeat
    // and the cable trails the head. Vary the kick over a four-bar phrase.
    const pi = Math.PI
    const down = Math.cos(2 * pi * (beat - 0.06))
    const step = Math.cos(pi * (beat - 0.09))
    const rock = Math.sin((pi * (beat - 0.14)) / 2)
    const drift = Math.sin((pi * beat) / 4)
    const lift = (1 - down) / 2
    const backbeat = (1 - step) / 2
    const accent = (1 + Math.cos((pi * beat) / 8)) / 2
    let x, y, tilt, hand, foot, tap
    switch (station) {
      case 'lofi': // A soft chin dip with a lazy heel lift.
        x = 6 * rock
        y = 12 * down + 3 * step
        tilt = 1.65 * down + 1.3 * rock + 0.6 * drift
        hand = 2.4 * step - 1.5 * lift
        foot = 2 * step - 2.5 * lift
        tap = 3.8 * lift
        break
      case 'vaporwave': // One long arc per bar, feet in half time.
        x = 23 * rock + 5 * drift
        y = 9 * step + 3 * down
        tilt = 3.6 * rock + 0.8 * drift
        hand = 3 * Math.cos((pi * beat) / 2) - 1
        foot = -4 * backbeat + 1.6 * drift
        tap = 3 * backbeat
        break
      case 'techno': {
        // Compress on every kick and spring up on the offbeat.
        const hit = ((1 + down) / 2) ** 2
        x = 11 * step
        y = 49 * hit - 25
        tilt = 2.8 * step + 1.3 * hit
        hand = 3 * hit - 5 * backbeat
        foot = 2 * hit - (5 + 4 * accent) * lift
        tap = 6 * lift
        break
      }
      case 'sunset': // A rolling two-step.
        x = 15 * step
        y = 10 * down + 6 * rock
        tilt = 2.6 * Math.sin(pi * beat) + 1.1 * rock
        hand = 3 * rock - 2 * lift
        foot = -6 * backbeat
        tap = 4 * (1 - backbeat)
        break
      case 'market': // Pop the wrist on two and four.
        x = 10 * rock
        y = 13 * down - 5 * step
        tilt = 2.2 * step + 1.4 * down
        hand = 2 - 7 * backbeat ** 4
        foot = -6 * lift + 2 * step
        tap = 5 * backbeat
        break
      case 'train': // A small, late nod and a brushed half-time shuffle.
        x = 8 * drift
        y = 8 * step + 4 * Math.cos(2 * pi * (beat - 0.13))
        tilt = 1.9 * rock + 0.9 * step
        hand = 2 * drift - 2 * backbeat
        foot = -3 * backbeat
        tap = 2.6 * lift
        break
    }
    if (!bowl.style.transform) art.classList.add('dancing')
    bowl.style.transform = translate(x * strength, y * strength) + rotate(tilt * strength)
    heel.style.transform = rotate(tap * strength)
    // Counter the parent's rotation so the kick and finger snap have their own arcs.
    kick.style.transform = rotate((foot - tilt) * strength)
    snap.style.transform = rotate((hand - 0.65 * tilt) * strength)
    // Let the sparkle tuck between the rising sneaker and the glove.
    spark.style.transform =
      translate(28 * lift * strength, (3 * foot + 2 * hand - 5 * tilt) * strength) +
      'scale(' +
      (1 - 0.17 * lift * strength).toFixed(2) +
      ')'
    cord.style.transform = rotate((3.5 * Math.sin(pi * (beat - 0.32)) - tilt) * strength)
    notes.style.transform =
      translate((x + 6 * tilt) * strength, -12 * lift * strength) + rotate(2 * step * strength)
  }
  return { move, rest }
}
