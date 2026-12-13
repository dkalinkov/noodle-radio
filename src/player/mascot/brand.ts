import type { StationName } from '../../shared/routes.js'
import { $ } from '../../shared/dom.js'

const PROPS = ['--spin', '--face-y', '--face-r', '--eye-l-x', '--eye-l-y', '--eye-r-x', '--eye-r-y']

function blink(phase: number, at: number, halfWidth: number) {
  const offset = (phase - at) / halfWidth
  return Math.abs(offset) < 1 ? (1 + Math.cos(Math.PI * offset)) / 2 : 0
}

// Spin the vinyl grooves, nod and wink the smiley face, and ripple the
// katakana sign on the beat. Custom properties keep the Credits <use> still.
export function brand(root: HTMLElement) {
  const disc = $<SVGSVGElement>('svg', root)
  const word = $<HTMLElement>('strong', root)
  const letters = [...(word.textContent ?? '')].map((char) => {
    const span = document.createElement('span')
    span.textContent = char
    return span
  })
  word.replaceChildren(...letters)

  function rest() {
    if (!root.classList.contains('grooving')) return
    root.classList.remove('grooving')
    for (const prop of PROPS) root.style.removeProperty(prop)
    disc.style.transform = ''
    for (const letter of letters) letter.style.transform = ''
  }

  function move(station: StationName, beat: number, strength: number) {
    const pi = Math.PI
    const down = Math.cos(2 * pi * (beat - 0.06))
    const hit = ((1 + down) / 2) ** 2
    const sway = Math.sin((pi * (beat - 0.1)) / 2)
    const phrase = ((beat % 16) + 16) % 16
    const wink = blink(phrase, 7.5, 0.36) * strength
    const shut = blink(phrase, 15.4, 0.3) * strength
    const rightShut = Math.max(wink, shut)

    let spinRate = 90,
      y = 2 * down,
      scale = 0.032 * hit,
      tilt = 5.5 * sway + 1.5 * down,
      waveAmp = 0.1,
      waveRate = 1
    switch (station) {
      case 'vaporwave':
        spinRate = 60
        y = 2.2 * sway
        scale = 0.024 * (0.5 + 0.5 * down)
        tilt = 7.5 * sway
        waveAmp = 0.12
        waveRate = 0.5
        break
      case 'techno':
        spinRate = 120
        y = 3.2 * hit - 1.6
        scale = 0.06 * hit
        tilt = 5.5 * Math.cos(pi * beat) + 2 * hit
        waveAmp = 0.13
        break
      case 'sunset':
        y = 2.1 * down
        scale = 0.035 * hit
        tilt = 6.5 * sway
        waveAmp = 0.11
        break
      case 'market':
        y = 2.5 * down
        scale = 0.045 * hit
        tilt = 6 * Math.cos(pi * beat) + 1.5 * down
        waveAmp = 0.12
        break
      case 'train':
        y = 2 * Math.cos(pi * (beat - 0.09)) + down
        scale = 0.035 * hit
        tilt = 5 * sway + 2 * down
        break
    }

    const spin = (((beat * spinRate) % 360) + 360) % 360
    if (!root.classList.contains('grooving')) root.classList.add('grooving')
    root.style.setProperty('--spin', spin.toFixed(1) + 'deg')
    root.style.setProperty('--face-y', (1.1 * down * strength).toFixed(2) + 'px')
    root.style.setProperty('--face-r', ((tilt + 3 * wink) * strength).toFixed(2) + 'deg')
    root.style.setProperty('--eye-l-x', (1 + 0.25 * shut).toFixed(3))
    root.style.setProperty('--eye-l-y', (1 - 0.86 * shut).toFixed(3))
    root.style.setProperty('--eye-r-x', (1 + 0.25 * rightShut).toFixed(3))
    root.style.setProperty('--eye-r-y', (1 - 0.86 * rightShut).toFixed(3))
    disc.style.transform =
      'translateY(' + (y * strength).toFixed(2) + 'px) scale(' + (1 + scale * strength).toFixed(4) + ')'

    for (let i = 0; i < letters.length; i++) {
      const phi = pi * beat * waveRate - i * 0.55
      const ly = -waveAmp * Math.sin(phi) * strength
      const lr = 2.8 * Math.cos(phi) * strength
      letters[i].style.transform = 'translateY(' + ly.toFixed(3) + 'em) rotate(' + lr.toFixed(2) + 'deg)'
    }
  }

  return { move, rest }
}
