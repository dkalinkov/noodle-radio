import './controls/layout.js'
import { selected as initialStation, seed as preset, live as initialLive, updateListeningLink } from './controls/links.js'
import { low, lowPower, status } from './controls/power.js'
import './tokyo/tokyo.js'
import './mascot/burst.js'
import { $ } from './dom.js'
import { url, loadInstruments } from '../audio/banks.js'
import { route } from '../shared/routes.js'
import { channels, SR } from '../shared/stations.js'
import { songInfo } from '../shared/song.js'
import { broadcastAt } from '../radio/broadcast.js'
import { recordCrate } from './collection/crate.js'
import { dancer } from './mascot/dance.js'

const ui = $('#panel'),
  controls = [...document.querySelectorAll('nav button')],
  toggle = $('.control'),
  broadcast = $('.live')
$('#info').onclick = () => {
  $('#credits pre').textContent = $('#session-credits').textContent
  $('#credits').showModal()
}
import { Scheduler, utcFrame } from '../audio/scheduler.js'
const randomSeed = () => Math.floor(Math.random() * 4294967296)
let audio, ctx,
  mixer,
  scope,
  job,
  active = false,
  loaded = false,
  failed = false,
  live = initialLive,
  previewTimer,
  selected = initialStation,
  generation = 0,
  muted = false
// Pick the opening side before starting Web Audio so the jacket is playable
// and collectible immediately, even when arriving via a listening link.
let record = live ? broadcastAt(selected, utcFrame()) : songInfo(selected, preset ?? randomSeed())
const updateRecord = recordCrate({
  get live() { return live },
  get active() { return active },
  toggle: () => toggle.click(),
  listen: (song) => play(song.channel, 'record', song.seed),
})
// A worker can render the next track well before its first note reaches the
// speakers. Publish changes against the audio clock, which pauses with playback.
let now = null,
  bar = null,
  lastSecond = -1
const timeline = $('.timeline'),
  progress = $('.timeline i')
const stamp = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0')
const listeningTime = () => audio.listeningTime()
const outputClock = { read: listeningTime }
function syncTrack() {
  if (!active || ctx.state !== 'running') return
  const clock = outputClock.read()
  const previous = now
  audio.advance(clock)
  now = audio.now
  bar = audio.bar
  if (now && now !== previous) {
    record = now
    updateListeningLink(now, live)
    lastSecond = -1
    if (!document.hidden) show()
  }
  if (!now) return
  // Web Audio can stop during device sleep. Also catch slow drift or a
  // corrected device clock using the existing draw and refill callbacks.
  const played = Math.min(clock, bar.end) - now.start
  if (live && Math.abs((utcFrame() - now.utc) / SR - played) > 0.35) return rejoinLive()
  if (document.hidden) return
  const elapsed = Math.max(0, Math.min(now.duration, played))
  if (Math.floor(elapsed) !== lastSecond) {
    $('.elapsed').textContent = stamp(elapsed)
    lastSecond = Math.floor(elapsed)
  }
  progress.style.transform = 'scaleX(' + elapsed / now.duration + ')'
  return clock
}
function show() {
  clearTimeout(previewTimer)
  if (live && !active && !now && !document.hidden) {
    record = broadcastAt(selected, utcFrame())
    previewTimer = setTimeout(show, (record.end - utcFrame()) * 1000 / SR + 1)
  }
  status(active, adaptive)
  requestDraw()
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
  $('.again').disabled = !now && !(live && !active)
  $('.list').disabled = active && !now
  $('.track p').textContent = c.style + '  ·  ' + record.tempo + ' BPM'
  toggle.setAttribute('aria-label', active ? 'Pause' : live ? 'Play live' : 'Play')
  ui.classList.toggle('playing', active)

  if (active && !loaded) $('.track p').textContent = 'Tuning in…'
  if (failed) $('.track p').textContent = 'Tap Play to retry'
  broadcast.setAttribute('aria-pressed', String(live && active))
  broadcast.querySelector('span').textContent = live && active ? 'Live' : 'Go live'
  broadcast.title = live && active
    ? 'Leave live and play this song from the start'
    : 'Join the live broadcast on this station'
  $('.again').title = live ? 'Replay in personal mode' : 'Replay song'
  $('.list').title = live ? 'Next song in personal mode' : 'Next song'
  toggle.title = active ? 'Pause' : live ? 'Join live now' : 'Play'
}
let ready,
  request,
  busy = false,
  adaptive = false
low.addEventListener('change', show)
function discardAudio() {
  audio?.discard()
}
function fail() {
  generation++
  failed = true
  active = loaded = busy = adaptive = false
  now = bar = request = null
  job?.terminate()
  job = ready = null
  discardAudio()
  if (ctx) {
    ctx.onstatechange = null
    if (ctx.state !== 'closed') ctx.close().catch(() => {})
    audio = ctx = scope = mixer = null
  }
  show()
}
function volume() {
  muted = $('#level').valueAsNumber === 0
  $('#mute').setAttribute('aria-label', muted ? 'Unmute' : 'Mute')
  ui.classList.toggle('quiet', muted)
  if (ctx) mixer.gain.setTargetAtTime($('#level').valueAsNumber / 100, ctx.currentTime, 0.018)
}
$('#level').oninput = volume
let oldLevel = 72
$('#mute').onclick = () => {
  if (!muted) oldLevel = $('#level').value
  $('#level').value = muted ? oldLevel : 0
  volume()
}
// Only one outstanding bar, and at most six seconds plus one bar queued.
// Refill from onended so playback continues when the UI is hidden.
function fill() {
  if (!active || !job || busy || !request || ctx.state !== 'running' || audio.ahead - ctx.currentTime >= 6) return
  busy = true
  if (live && request.ch !== undefined) request.liveFrame = utcFrame()
  job.postMessage({ ...request, low: lowPower() })
  request = { id: generation }
}
function rejoinLive() {
  discardAudio()
  tune(selected, 'live')
  show()
}
function receive({ data }) {
  busy = false
  if (data.id !== generation) return fill()
  const { id } = data
  const result = audio.schedule(data, live, () => {
    if (id !== generation) return
    syncTrack()
    fill()
  })
  if (result === 'rejoin') return rejoinLive()
  if (result === 'skip') return fill()
  if (!loaded || adaptive !== data.conserve) {
    loaded = true
    adaptive = data.conserve
    show()
  }
  fill()
}
function tune(channel, action, savedSeed) {
  const id = ++generation
  // Hold the outgoing jacket on Skip until the worker's successor is audible.
  if (live) record = broadcastAt(channel, utcFrame())
  else if (savedSeed !== undefined || channel !== record.channel) {
    record = songInfo(channel, savedSeed ?? randomSeed())
  }
  const { seed } = record
  now = bar = request = null
  lastSecond = -1
  loaded = false
  selected = channel
  audio.select(live || action === 'replay' ? 0.14 : 0.65)
  if (!job) {
    const worker = new Worker(url)
    job = worker
    worker.onmessage = (event) => {
      if (worker === job) receive(event)
    }
    worker.onerror = () => {
      if (worker === job) fail()
    }
    ready = loadInstruments(job)
  }
  ready
    .then(() => {
      if (id !== generation || !job) return
      request = {
        id,
        ch: channel,
        seed,
        skip: action === 'skip',
      }
      fill()
    })
    .catch((err) => {
      if (id === generation) {
        console.error(err)
        fail()
      }
    })
}
async function play(ch = selected, action = null, savedSeed) {
  let context
  try {
    if (ctx?.state === 'closed') fail()
    failed = false
    if (!ctx) {
      audio = new Scheduler($('#level').valueAsNumber / 100)
      ctx = audio.ctx
      ctx.onstatechange = () => {
        if (ctx.state === 'closed') fail()
        else {
          fill()
          requestDraw()
        }
      }
      mixer = audio.mixer
      scope = audio.scope
    }
    context = ctx
    if (action) live = action === 'live'
    const rejoin = live && !active
    const change = !job || action || selected !== ch || rejoin
    if (!active && change) discardAudio()
    active = true
    if (change) tune(ch, action, savedSeed)
    const starting = ctx.resume()
    show()
    await starting
    fill()
  } catch (err) {
    if (context && context !== ctx) return
    console.error(err)
    fail()
  }
}
toggle.onclick = () => {
  if (!active) return play()
  active = false
  if (live) {
    // A resumed broadcast starts at the new wall time. Discard buffered
    // sources now so none can play briefly when the context wakes up.
    generation++
    now = bar = request = null
    loaded = false
    lastSecond = -1
    discardAudio()
  }
  const context = ctx
  context.suspend().catch(() => {
    if (context === ctx) fail()
  })
  show()
}
broadcast.onclick = () => play(selected, live && active ? 'replay' : 'live')
controls.forEach((el) => (el.onclick = () => play(Number(el.dataset.id))))
$('.list').onclick = () => play(selected, 'skip')
$('.again').onclick = () => play(selected, 'replay')
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement === document.body && !document.querySelector('dialog[open]')) {
    e.preventDefault()
    if (!e.repeat) toggle.click()
  }
})
const field = $('.wave'),
  values = new Uint8Array(512)
const star = $('.star'),
  sticker = $('.sticker'),
  mascot = dancer($('.mascot'))
const bars = document.createElementNS('http://www.w3.org/2000/svg', 'path')
field.appendChild(bars)
const still = matchMedia('(prefers-reduced-motion: reduce)')
let frame, timer,
  danceStart = null,
  lastSpectrum = -Infinity
function requestDraw() {
  if (frame || document.hidden) return
  clearTimeout(timer)
  frame = requestAnimationFrame(draw)
}
function draw(time) {
  const clock = syncTrack()
  frame = null
  const reduced = lowPower() || adaptive
  const playing = active && loaded && ctx.state === 'running'
  const moving = playing && !still.matches
  // Use each scheduled bar, including rubato, rather than accumulating
  // nominal BPM. All motion shares this one visible-tab draw loop.
  if (moving && !reduced && clock !== undefined && clock < bar.end) {
    const beats = 4 * (bar.index + ((clock - bar.start) * SR) / bar.frames)
    // Ease back into the current pose after a pause without shifting the beat.
    danceStart ??= clock
    const elapsed = clock - Math.max(now.start, danceStart)
    const remaining = now.start + now.duration - clock
    const fade = Math.max(0, Math.min(1, elapsed / 0.2, remaining / 0.2))
    const quiet = bar.name === 'break' || bar.name === 'quiet' || bar.name === 'outro'
    mascot.move(route[now.channel], beats, fade * (quiet ? 0.65 : 1))
    const sway = 0.5 - 0.5 * Math.cos((beats * Math.PI) / 2)
    const pulse = 0.5 - 0.5 * Math.cos(beats * Math.PI)
    star.style.transform = 'rotate(' + (9 + 3 * pulse) + 'deg) scale(' + (1 + 0.13 * pulse) + ')'
    sticker.style.transform = 'rotate(' + (12 - 19 * sway) + 'deg)'
  } else {
    danceStart = null
    mascot.rest()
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
function spectrum(moving) {
  if (moving) scope.getByteFrequencyData(values)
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
function refreshPlayer() {
  if (document.hidden) {
    clearTimeout(previewTimer)
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = null
  } else {
    if (active && ctx.state !== 'running') {
      if (live) discardAudio()
      return play(selected, live ? 'live' : null)
    }
    syncTrack()
    show()
  }
}
document.addEventListener('visibilitychange', refreshPlayer)
window.addEventListener('pageshow', refreshPlayer)
window.addEventListener('resize', show)
document.fonts.ready.then(show)
show()
volume()

export {
  $, ctx, now, bar, generation, audio, selected, syncTrack, listeningTime, outputClock, ready, scope,
  active, busy, mixer, ui, controls, toggle, low, live, timeline, job, loaded, mascot,
  utcFrame, broadcastAt, SR, url, loadInstruments,
}
