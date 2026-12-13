import type { StationName } from '../../shared/routes.js'
import { $ } from '../../shared/dom.js'
import { stationLooks } from '../controls/preferences.js'

// Ease into and out of a gesture at the end of each two-bar phrase.
function gesture(beat: number, peak: number, halfWidth: number) {
  if (!stationLooks.checked) return 0
  const phase = ((beat % 8) - peak) / halfWidth
  return Math.abs(phase) < 1 ? (1 + Math.cos(Math.PI * phase)) / 2 : 0
}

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
      case 'lofi': {
        // Slip in a second, smaller nod on the last offbeat.
        const nod = gesture(beat, 7.59, 0.39)
        x = 6 * rock
        y = 12 * down + 3 * step + 16 * nod
        tilt = 1.65 * down + 1.3 * rock + 0.6 * drift + 1.6 * nod
        hand = 2.4 * step - 1.5 * lift
        foot = 2 * step - 2.5 * lift
        tap = 3.8 * lift
        break
      }
      case 'vaporwave': {
        // Lean into the long arc with a slow sweep of the glove.
        const sweep = gesture(beat, 6.7, 1.3)
        x = 23 * rock + 5 * drift - 14 * sweep
        y = 9 * step + 3 * down
        tilt = 3.6 * rock + 0.8 * drift - 1.5 * sweep
        hand = 3 * Math.cos((pi * beat) / 2) - 1 - 6 * sweep
        foot = -4 * backbeat + 1.6 * drift
        tap = 3 * backbeat
        break
      }
      case 'techno': {
        // Punch the last kick a little higher and throw the hand up with it.
        const punch = gesture(beat, 7.54, 0.46)
        const hit = ((1 + down) / 2) ** 2
        x = 11 * step
        y = 49 * hit - 25 - 10 * punch
        tilt = 2.8 * step + 1.3 * hit
        hand = 3 * hit - 5 * backbeat - 3 * punch
        foot = 2 * hit - (5 + 4 * accent) * lift - 5 * punch
        tap = 6 * lift
        break
      }
      case 'sunset': {
        // Roll from heel to toe, leaning over the planted sneaker.
        const roll = gesture(beat, 7, 1)
        x = 15 * step - 13 * roll
        y = 10 * down + 6 * rock
        tilt = 2.6 * Math.sin(pi * beat) + 1.1 * rock - 2 * roll
        hand = 3 * rock - 2 * lift
        foot = -6 * backbeat
        tap = 4 * (1 - backbeat) - 3 * roll
        break
      }
      case 'market': {
        // Pop the wrist on two and four, then flick it back.
        const flick = gesture(beat, 7.47, 0.38)
        x = 10 * rock
        y = 13 * down - 5 * step
        tilt = 2.2 * step + 1.4 * down
        hand = 2 - 7 * backbeat ** 4 + 8 * flick
        foot = -6 * lift + 2 * step
        tap = 5 * backbeat
        break
      }
      case 'train': {
        // A late nod and a shuffle on the swung eighth.
        const brush = gesture(beat, 6 + 2 / 3, 0.55)
        x = 8 * drift
        y = 8 * step + 4 * Math.cos(2 * pi * (beat - 0.13))
        tilt = 1.9 * rock + 0.9 * step
        hand = 2 * drift - 2 * backbeat
        foot = -3 * backbeat - 5 * brush
        tap = 2.6 * lift + 4 * brush
        break
      }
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
