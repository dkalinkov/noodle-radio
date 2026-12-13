import type { Transport } from '../../audio/transport.js'
import { route } from '../../shared/routes.js'
import { SR } from '../../shared/stations.js'
import { lowPower } from '../controls/power.js'
import { $ } from '../../shared/dom.js'
import { brand } from './brand.js'
import { dancer } from './dance.js'

export function animation(player: Transport, beat: (time: number | undefined, moving: boolean) => void) {
  const field = $('.wave'),
    values = new Uint8Array(512)
  const star = $('.star'),
    sticker = $('.sticker'),
    mascot = dancer($('.mascot')),
    logo = brand($('.brand'))
  const bars = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  field.appendChild(bars)
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0,
    timer: number | undefined,
    danceStart: number | null = null,
    lastSpectrum = -Infinity
  function requestDraw() {
    if (frame || document.hidden) return
    clearTimeout(timer)
    frame = requestAnimationFrame(draw)
  }
  function draw(time: number) {
    const clock = player.syncTrack()
    const { active, loaded, adaptive, audio } = player
    const now = audio?.now,
      bar = audio?.bar
    frame = 0
    const reduced = lowPower() || adaptive
    const playing = active && loaded && audio?.ctx.state === 'running'
    const moving = playing && !still.matches
    beat(clock, moving && !reduced)
    // Use each scheduled bar, including rubato, rather than accumulating
    // nominal BPM. All motion shares this one visible-tab draw loop.
    if (moving && !reduced && clock !== undefined && bar && now && clock < bar.end) {
      const beats = 4 * (bar.index + ((clock - bar.start) * SR) / bar.frames)
      // Ease back into the current pose after a pause without shifting the beat.
      danceStart ??= clock
      const elapsed = clock - Math.max(now.start, danceStart)
      const remaining = now.start + now.duration - clock
      const fade = Math.max(0, Math.min(1, elapsed / 0.2, remaining / 0.2))
      const quiet = bar.name === 'break' || bar.name === 'quiet' || bar.name === 'outro'
      const energy = fade * (quiet ? 0.65 : 1)
      mascot.move(route[now.channel], beats, energy)
      logo.move(route[now.channel], beats, energy)
      const sway = 0.5 - 0.5 * Math.cos((beats * Math.PI) / 2)
      const pulse = 0.5 - 0.5 * Math.cos(beats * Math.PI)
      star.style.transform = 'rotate(' + (9 + 3 * pulse) + 'deg) scale(' + (1 + 0.13 * pulse) + ')'
      sticker.style.transform = 'rotate(' + (12 - 19 * sway) + 'deg)'
    } else {
      danceStart = null
      mascot.rest()
      logo.rest()
      if (star.style.transform) star.style.transform = sticker.style.transform = ''
    }
    // Skip alternate spectrum reads on fast tracks and draw the idle wave once.
    if (moving && time - lastSpectrum >= 46) {
      lastSpectrum = time
      spectrum(true)
    } else if (!moving && (lastSpectrum !== -Infinity || !bars.hasAttribute('d'))) {
      lastSpectrum = -Infinity
      spectrum(false)
    }
    if (playing && !document.hidden) {
      // Keep the old 52 ms cadence for slow sways. Shorter waits give the
      // fastest kicks enough poses without running at the display refresh rate.
      const delay = now ? Math.min(52, 3400 / now.tempo) : 25
      timer = setTimeout(requestDraw, still.matches ? 220 : reduced ? 210 : Math.max(25, delay))
    }
  }
  function spectrum(moving: boolean) {
    if (moving) player.audio?.scope.getByteFrequencyData(values)
    let d = ''
    for (let i = 0; i < 65; i++) {
      const bin = Math.round(1 + i * 1.6 + i * i * 0.061)
      const h = moving
        ? 2 + Math.round(24 * (values[bin] / 255) ** 2.4)
        : 2 + Math.round(Math.abs(Math.cos(i * 0.19 + 2)) * (7 + 11 * Math.sin(32 + i * 312) ** 2))
      d += 'M' + (2 + i * 4.93).toFixed(1) + ' ' + (30 - h) + 'v' + 2 * h
    }
    bars.setAttribute('d', d)
  }
  still.addEventListener('change', requestDraw)

  function stop() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = 0
  }
  return { requestDraw, stop, mascot }
}
