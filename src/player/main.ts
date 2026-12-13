import './tokyo/tokyo.js'
import './mascot/burst.js'
import './controls/layout.js'
import { $ } from '../shared/dom.js'
import { Transport } from '../audio/transport.js'
import { stationButtons } from './controls/stations.js'
import { route } from '../shared/routes.js'
import { channels } from '../shared/stations.js'
import { recordCrate } from './collection/crate.js'
import { bandControls } from './band/band.js'
import { soundControls } from './sounds/sounds.js'
import { animation } from './mascot/animation.js'
import { selected, seed, live, updateListeningLink } from './controls/links.js'
import { lowPower, status } from './controls/power.js'
import { low, stationLooks } from './controls/preferences.js'

const ui = $('#panel'),
  controls = stationButtons((id) => player.play(id)),
  toggle = $('.control'),
  broadcast = $('.live')
$('#info').onclick = () => {
  $('#credits pre').textContent = $('#session-credits').textContent
  $<HTMLDialogElement>('#credits').showModal()
}

const level = $<HTMLInputElement>('#level')
let lastSecond = -1
let previewTimer: number | undefined
const timeline = $('.timeline'),
  progress = $('.timeline i')
const stamp = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0')
export const player = new Transport(selected, seed, live, {
  change: show,
  redraw: () => display.requestDraw(),
  lowPower,
  volume: () => level.valueAsNumber / 100,
  track(song, live) {
    lastSecond = -1
    updateListeningLink(song, live)
  },
  progress(elapsed, duration) {
    if (Math.floor(elapsed) !== lastSecond) {
      $('.elapsed').textContent = stamp(elapsed)
      lastSecond = Math.floor(elapsed)
    }
    progress.style.transform = 'scaleX(' + elapsed / duration + ')'
  },
})
const band = bandControls(player)
const updateSounds = soundControls(player)
export const display = animation(player, band.tick)
const updateRecord = recordCrate({
  get personalTrack() {
    return player.live ? null : (player.audio?.now ?? null)
  },
  get active() {
    return player.active
  },
  toggle: () => player.toggle(),
  listen: (song) => player.play(song.channel, 'record', song.seed),
})

function updateLooks() {
  if (stationLooks.checked) ui.dataset.station = route[player.selected]
  else delete ui.dataset.station
}
stationLooks.addEventListener('change', updateLooks)

function show() {
  const { selected, active, loaded, live, failed } = player
  const now = player.audio?.now
  clearTimeout(previewTimer)
  if (live && !active && !now && !document.hidden) {
    previewTimer = setTimeout(show, player.preview())
  }
  const { record } = player
  updateLooks()
  status(active, player.adaptive)
  band.update()
  updateSounds()
  display.requestDraw()
  const c = channels[selected]
  controls.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === selected)))
  updateRecord(record)
  $('h2').textContent = record.title
  $('h2').style.removeProperty('font-size')
  // Measure long song names in the actual typeface, including on narrow phones.
  const heading = $('h2')
  if (heading.scrollWidth > heading.clientWidth && heading.clientWidth) {
    heading.style.fontSize =
      Math.max(
        14,
        (parseFloat(getComputedStyle(heading).fontSize) * heading.clientWidth) / heading.scrollWidth - 0.3,
      ) + 'px'
  }
  timeline.hidden = !now
  if (now) {
    $('.total').textContent = stamp(now.duration)
    $('.elapsed').textContent = stamp(Math.max(0, lastSecond))
  }
  $<HTMLButtonElement>('.again').disabled = !now && !(live && !active)
  $<HTMLButtonElement>('.list').disabled = active && !now
  $('.track p').textContent = c.style + '  ·  ' + record.tempo + ' BPM'
  toggle.setAttribute('aria-label', active ? 'Pause' : live ? 'Play live' : 'Play')
  ui.classList.toggle('playing', active)

  if (active && !loaded) $('.track p').textContent = 'Tuning in…'
  if (failed) $('.track p').textContent = 'Tap Play to retry'
  broadcast.setAttribute('aria-pressed', String(live && active))
  broadcast.querySelector('span')!.textContent = live && active ? 'Live' : 'Go live'
  broadcast.title =
    live && active
      ? 'Leave live and play this song from the start'
      : 'Join the live broadcast on this station'
  $<HTMLButtonElement>('.again').title = live ? 'Replay in personal mode' : 'Replay song'
  $<HTMLButtonElement>('.list').title = live ? 'Next song in personal mode' : 'Next song'
  toggle.title = active ? 'Pause' : live ? 'Join live now' : 'Play'
}

low.addEventListener('change', show)
let muted = false,
  oldLevel = 72
function volume() {
  muted = level.valueAsNumber === 0
  $('#mute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute')
  ui.classList.toggle('quiet', muted)
  const { audio } = player
  if (audio) audio.mixer.gain.setTargetAtTime(level.valueAsNumber / 100, audio.ctx.currentTime, 0.018)
}
level.oninput = volume
$('#mute').onclick = () => {
  if (!muted) oldLevel = level.valueAsNumber
  level.valueAsNumber = muted ? oldLevel : 0
  volume()
}
toggle.onclick = () => player.toggle()
broadcast.onclick = () => player.play(player.selected, player.live && player.active ? 'replay' : 'live')
$('.list').onclick = () => player.play(player.selected, 'skip')
$('.again').onclick = () => player.play(player.selected, 'replay')
document.addEventListener('keydown', (e) => {
  if (
    e.code === 'Space' &&
    document.activeElement === document.body &&
    !document.querySelector('dialog[open]')
  ) {
    e.preventDefault()
    if (!e.repeat) toggle.click()
  }
})

function refreshPlayer() {
  if (document.hidden) {
    clearTimeout(previewTimer)
    display.stop()
    player.hide()
  } else player.refresh()
}
document.addEventListener('visibilitychange', refreshPlayer)
window.addEventListener('pageshow', refreshPlayer)
window.addEventListener('resize', show)
document.fonts.ready.then(show)
show()
volume()
