import { $ } from '../../shared/dom.js'
import { lightingMenu } from './picker.js'

// The shop follows wall time, even while the audio clock is paused.

const root = document.documentElement
const picker = $<HTMLButtonElement>('#lighting')
const clock = $<HTMLTimeElement>('.clock time')
const tokyo = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tokyo',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
})
// Each stop paints the sky from top to bottom, then the two rows of roofs.
const palettes = {
  morning: ['dbcafa', 'ffc9d5', 'fff1be', 'ffb5af', 'ef999f'],
  day: ['fda9c5', 'fda9c5', 'ffb7c9', 'f890ac', 'ec7e9f'],
  sunset: ['ff9399', 'ffae73', 'ffe590', 'f79667', 'd25b67'],
  dusk: ['79599d', 'ec86bc', 'ffa57f', 'bf5993', '72356e'],
  night: ['241640', '834485', 'fc6d9e', '713466', '331840'],
}
// Minutes since midnight. Dawn follows the twilight colors in reverse.
type Sky = keyof typeof palettes
const stops: [number, Sky][] = [
  [0, 'night'],
  [270, 'night'],
  [330, 'dusk'],
  [405, 'morning'],
  [510, 'morning'],
  [660, 'day'],
  [870, 'day'],
  [1005, 'sunset'],
  [1050, 'sunset'],
  [1110, 'dusk'],
  [1200, 'night'],
  [1440, 'night'],
]
function paintSky(minutes: number) {
  const next = stops.findIndex(([at]) => minutes < at)
  const [start, a] = stops[next - 1]
  const [end, b] = stops[next]
  const t = (minutes - start) / (end - start)
  const mix = (x: number, y: number) => x + (y - x) * t
  const weight = (name: Sky) => mix(Number(a === name), Number(b === name))
  const colors = palettes[a].map((hex, i) =>
    [0, 2, 4].map((offset) => {
      const channel = (s: string) => parseInt(s.slice(offset, offset + 2), 16)
      return Math.round(mix(channel(hex), channel(palettes[b][i])))
    }),
  )
  const properties = ['sky', 'middle', 'horizon', 'far', 'near']
  colors.forEach((rgb, i) => root.style.setProperty('--' + properties[i], 'rgb(' + rgb.join(',') + ')'))
  const neon = weight('night') + 0.4 * weight('dusk')
  root.style.setProperty('--neon', String(neon))
  root.style.setProperty('--sun', String(weight('sunset')))
  // The station names sit on the sky, the wallpaper link on the nearest roofs.
  const brightness = (color: number[]) => {
    const [r, g, blue] = color.map((x) => ((x / 255 + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue
  }
  root.style.setProperty('--roof-ink', brightness(colors[4]) < 0.18 ? 'white' : 'black')
  const luminance = brightness(colors[0])
  root.classList.toggle('dark', luminance < 0.18)
  root.classList.toggle('twilight', luminance >= 0.18 && luminance < 0.21)
  root.dataset.light = t < 0.5 ? a : b
}

const previews: Partial<Record<string, number>> = { morning: 450, day: 720, sunset: 1020, night: 0 }
// Use the shop's colors for each fixed sky in both menus.
for (const [scene, [sky, middle, horizon]] of Object.entries(palettes)) {
  const option = document.querySelector<HTMLButtonElement>(`#sky-menu [value="${scene}"]`)
  option?.style.setProperty('--sky-swatch', `#${sky}, #${middle}, #${horizon}`)
}

const requested = new URLSearchParams(location.search).get('light')
// Start each visit in Tokyo unless the link explicitly asks for local time.
let local = requested === 'local'

let timer: number | undefined
function update() {
  clearTimeout(timer)
  if (document.hidden) return
  const now = new Date()
  // Read the device zone afresh each minute, including after travel or sleep.
  const time = local ? now.toTimeString().slice(0, 5) : tokyo.format(now)
  const [hour, minute] = time.split(':').map(Number)
  clock.dateTime = time
  clock.textContent =
    (local ? 'Local, ' : 'Tokyo, ') + (hour % 12 || 12) + time.slice(2) + (hour < 12 ? ' AM' : ' PM')
  picker.setAttribute(
    'aria-label',
    clock.textContent + ' · Shop clock and lighting · ' + $('#lighting-choice').textContent,
  )
  paintSky(previews[picker.value] ?? hour * 60 + minute)
  timer = setTimeout(update, 60000 - (now.getTime() % 60000))
}
document.addEventListener('visibilitychange', update)
window.addEventListener('pageshow', update)
const initial = requested && Object.hasOwn(previews, requested) ? requested : local ? 'local' : 'auto'
lightingMenu(initial, (value) => {
  // Fixed lighting previews leave the selected clock running.
  if (value === 'local' || value === 'auto') local = value === 'local'
  update()
})
