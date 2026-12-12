const $ = (s) => document.querySelector(s)
const ui = $('#panel'),
  controls = [...document.querySelectorAll('nav button')],
  toggle = $('.control'),
  label = $('.live')
$('#info').onclick = () => {
  $('dialog pre').textContent = $('#session-credits').textContent
  $('dialog').showModal()
}
// Optional listening links. The URL carries only a station and a 32-bit seed.
const params = new URLSearchParams(location.search)
const route = ['sunset', 'market', 'train', 'lofi', 'vaporwave', 'techno']
const stationId = route.indexOf(params.get('station'))
const initial = params.get('seed')
let preset =
  stationId >= 0 && /^\d{1,10}$/.test(initial) && Number(initial) < 4294967296 ? Number(initial) : null
let ctx,
  mixer,
  scope,
  job,
  stream,
  audible,
  ahead,
  active = false,
  loaded = false,
  selected = stationId < 0 ? 3 : stationId,
  generation = 0,
  muted = false
const timeFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tokyo',
  hour: 'numeric',
  minute: '2-digit',
})
function resize() {
  const w = document.documentElement.clientWidth,
    h = document.documentElement.clientHeight,
    phone = w / h < 1.04
  ui.classList.toggle('phone', phone)
  const xs = phone ? 440 : 1440,
    ys = phone ? 882 : 900
  const z = phone ? Math.min(w / xs, Math.max(h / ys, 0.73)) : Math.min(w / xs, h / ys)
  document.documentElement.style.setProperty('--scale', z)
  ui.style.left = (w - xs * z) / 2 + 'px'
  ui.style.top = Math.max((h - ys * z) / 2, 0) + 'px'
  document.body.style.height = Math.max(h, Math.ceil(ys * z)) + 'px'
}
resize()
window.addEventListener('resize', resize)
const clock = () => {
  $('.clock').textContent = 'Tokyo, ' + timeFormat.format(new Date())
}
clock()
setInterval(clock, 10000)

// A worker can render the next track well before its first note reaches the
// speakers. Publish changes against the audio clock, which pauses with playback.
let now = null,
  bar = null,
  pending = [],
  lastSecond = -1
const timeline = $('.timeline'),
  progress = $('.timeline i')
const stamp = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0')
// currentTime can lead the speakers by a sizeable fraction of a beat.
// Interpolate between output timestamps without passing the render head.
function listeningTime() {
  const output = ctx.getOutputTimestamp?.()
  if (output?.performanceTime > 0) {
    const age = (performance.now() - output.performanceTime) / 1000
    // The first timestamp on resume can still be from before suspension.
    if (age < Math.max(0.05, 2 * ctx.baseLatency)) return Math.min(ctx.currentTime, output.contextTime + age)
  }
  return ctx.currentTime - (ctx.outputLatency || 0)
}
function syncTrack() {
  if (!active || ctx.state !== 'running') return
  const clock = listeningTime()
  while (pending.length && clock >= pending[0].start) {
    bar = pending.shift()
    if (!bar.track) continue
    now = bar.track
    lastSecond = -1
    if (!document.hidden) show()
  }
  if (!now || document.hidden) return
  const elapsed = Math.max(0, Math.min(now.duration, clock - now.start))
  if (Math.floor(elapsed) !== lastSecond) {
    $('.elapsed').textContent = stamp(elapsed)
    lastSecond = Math.floor(elapsed)
  }
  progress.style.transform = 'scaleX(' + elapsed / now.duration + ')'
  return clock
}
function show() {
  status()
  requestDraw()
  const c = channels[selected]
  controls.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === selected)))
  $('.sleeve').style.backgroundPosition = c.cover
  $('.sleeve').style.filter = c.tint || ''
  $('h2').textContent = now?.title || c.name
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
  $('.again').disabled = !now
  $('.list').disabled = !!job && !now
  $('.track p').textContent = now ? c.style + '  ·  ' + now.tempo + ' BPM' : c.style
  toggle.setAttribute('aria-label', active ? 'Pause' : 'Play')
  ui.classList.toggle('playing', active)

  label.textContent = active ? (loaded ? 'ON AIR' : 'TUNING') : 'PLAY'
}
// Decode sequentially, transferring ownership as soon as each bank is ready.
// The active Worker owns all instrument data for the lifetime of the player.
async function loadInstruments(worker) {
  const decoder = new OfflineAudioContext(1, 1, SR)
  for (const [bank, id] of [
    ['notes', '#takes'],
    ['touch', '#touch'],
    ['keys', '#keys'],
  ]) {
    const packed = atob($(id).textContent.trim())
    const bytes = new Uint8Array(packed.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = packed.charCodeAt(i)
    const audio = await decoder.decodeAudioData(bytes.buffer)
    const samples = audio.getChannelData(0)
    worker.postMessage({ bank, samples }, [samples.buffer])
  }
}
const url = URL.createObjectURL(new Blob([$('#synthesis').textContent], { type: 'text/javascript' }))
let ready,
  request,
  busy = false,
  light = false
const low = $('#low')
try {
  low.checked = localStorage.getItem('noodle-low') === 'yes'
} catch {}
if (params.has('power')) low.checked = params.get('power') === 'low'
const small = navigator.hardwareConcurrency <= 2 || navigator.deviceMemory <= 2
function status() {
  const conserving = low.checked || small || light
  ui.classList.toggle('low', conserving)
  $('#mode').textContent = low.checked
    ? 'Fewer layers and less motion'
    : !active
      ? 'Automatic'
      : conserving
        ? 'Automatic · saving power'
        : 'Automatic · full sound'
}
low.onchange = () => {
  try {
    localStorage.setItem('noodle-low', low.checked ? 'yes' : 'no')
  } catch {}
  status()
  requestDraw()
}
const sources = new Set()
function release(bus, when) {
  if (!bus) return
  for (const source of sources) if (source.bus === bus) source.stop(when)
}
function fail() {
  generation++
  active = loaded = busy = light = false
  now = bar = request = null
  pending = []
  show()
  label.textContent = 'RETRY'
  $('.track p').textContent = 'Audio stopped. Tap play to retry.'
  job?.terminate()
  job = ready = null
  for (const source of sources) source.stop()
  sources.clear()
  audible?.disconnect()
  stream?.disconnect()
  stream = audible = null
  ctx?.suspend()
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
  if (!active || !job || busy || !request || ahead - ctx.currentTime >= 6) return
  busy = true
  job.postMessage({ ...request, low: low.checked || small })
  request = { id: generation }
}
function receive({ data }) {
  busy = false
  if (data.id !== generation) return fill()
  const { left, right, track, id } = data
  if (light !== data.light) {
    light = data.light
    status()
  }
  const buffer = ctx.createBuffer(2, left.length, SR)
  buffer.copyToChannel(left, 0)
  buffer.copyToChannel(right, 1)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(stream)
  source.bus = stream
  sources.add(source)
  source.onended = () => {
    source.disconnect()
    sources.delete(source)
    if (id === generation) {
      syncTrack()
      fill()
    }
  }
  ahead = Math.max(ahead, ctx.currentTime + 0.03)
  pending.push({
    ...data.bar,
    start: ahead,
    end: ahead + buffer.duration,
    track: track && { ...track, start: ahead },
  })
  if (!loaded) {
    const old = audible
    if (old) {
      const fade = stream.fade
      old.gain.cancelScheduledValues(ctx.currentTime)
      old.gain.setValueAtTime(old.gain.value, ctx.currentTime)
      old.gain.linearRampToValueAtTime(0, ahead + fade)
      stream.gain.setValueAtTime(0, ahead)
      stream.gain.linearRampToValueAtTime(1, ahead + fade)
      release(old, ahead + fade)
    }
    audible = stream
    loaded = true
    show()
  }
  source.start(ahead)
  ahead += buffer.duration
  fill()
}
function tune(channel, action) {
  const id = ++generation
  const firstSeed = channel === stationId && !action ? preset : null
  preset = null
  const previousTrack = now
  if (stream && stream !== audible) stream.disconnect()
  now = bar = request = null
  pending = []
  lastSecond = -1
  loaded = false
  selected = channel
  ahead = 0
  stream = ctx.createGain()
  stream.fade = action === 'replay' ? 0.14 : 0.65
  stream.connect(scope)
  if (!job) {
    job = new Worker(url)
    job.onmessage = receive
    job.onerror = fail
    ready = loadInstruments(job)
  }
  ready
    .then(() => {
      if (id !== generation || !job) return
      request = {
        id,
        ch: channel,
        seed:
          action === 'replay' ? previousTrack.seed : (firstSeed ?? Math.floor(Math.random() * 4294967296)),
        skip: action === 'skip' ? previousTrack : null,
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
async function play(ch = selected, action = null) {
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'playback' })
      ctx.onstatechange = requestDraw
      mixer = ctx.createGain()
      scope = ctx.createAnalyser()
      scope.fftSize = 1024
      scope.connect(mixer)
      mixer.connect(ctx.destination)
      mixer.gain.value = $('#level').valueAsNumber / 100
    }
    const starting = ctx.resume()
    active = true
    if (!job || action || selected !== ch) tune(ch, action)
    show()
    await starting
    fill()
  } catch (err) {
    console.error(err)
    fail()
  }
}
toggle.onclick = () => {
  if (!active) return play()
  active = false
  ctx.suspend()
  show()
}
controls.forEach((el) => (el.onclick = () => play(Number(el.dataset.id))))
$('.list').onclick = () => play(selected, 'skip')
$('.again').onclick = () => play(selected, 'replay')
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement === document.body) {
    e.preventDefault()
    toggle.click()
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
  const reduced = low.checked || small || light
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = null
  } else show()
})
window.addEventListener('resize', show)
document.fonts.ready.then(show)
show()
volume()
