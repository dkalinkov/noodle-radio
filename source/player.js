const $ = (s) => document.querySelector(s)
const ui = $('#panel'),
  controls = [...document.querySelectorAll('nav button')],
  toggle = $('.control'),
  broadcast = $('.live')
$('#info').onclick = () => {
  $('#credits pre').textContent = $('#session-credits').textContent
  $('#credits').showModal()
}
// Optional listening links carry a station and a 32-bit seed.
const params = new URLSearchParams(location.search)
const route = ['sunset', 'market', 'train', 'lofi', 'vaporwave', 'techno']
const stationId = route.indexOf(params.get('station'))
const initial = params.get('seed')
const preset =
  stationId >= 0 && /^\d{1,10}$/.test(initial) && Number(initial) < 4294967296 ? Number(initial) : null
const utcFrame = () => Date.now() * (SR / 1000)
const randomSeed = () => Math.floor(Math.random() * 4294967296)
let ctx,
  mixer,
  scope,
  job,
  stream,
  audible,
  ahead,
  active = false,
  loaded = false,
  failed = false,
  live = preset === null && params.get('live') === '1',
  previewTimer,
  joining,
  selected = stationId < 0 ? 3 : stationId,
  generation = 0,
  muted = false
// Pick the opening side before starting Web Audio so the jacket is playable
// and collectible immediately, even when arriving via a listening link.
let record = live ? broadcastAt(selected, utcFrame()) : songInfo(selected, preset ?? randomSeed())
const updateRecord = recordCrate()
function resize() {
  const w = document.documentElement.clientWidth,
    h = document.documentElement.clientHeight,
    phone = w / h < 1.04
  ui.classList.toggle('phone', phone)
  const xs = phone ? 440 : 1440,
    ys = phone ? 882 : 900
  // Keep the bottom controls on screen down to a 320 × 568 phone.
  const z = Math.min(w / xs, Math.max(h / ys, phone ? 0.64 : 0))
  document.documentElement.style.setProperty('--scale', z)
  ui.style.left = (w - xs * z) / 2 + 'px'
  ui.style.top = Math.max((h - ys * z) / 2, 0) + 'px'
  document.body.style.height = Math.max(h, Math.ceil(ys * z)) + 'px'
}
resize()
window.addEventListener('resize', resize)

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
    if (age < Math.max(0.05, 2 * (ctx.baseLatency || 0))) return Math.min(ctx.currentTime, output.contextTime + age)
  }
  return ctx.currentTime - (ctx.outputLatency || 0)
}
// Keep listening links current, including worker-selected skips. Leave a
// fresh unseeded session random on reload until the listener goes live.
function updateListeningLink() {
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return
  const link = new URL(location.href)
  const query = link.searchParams
  if (!live && !query.has('seed') && query.get('live') !== '1') return
  query.set('station', route[now.channel])
  if (live) {
    query.delete('seed')
    query.set('live', '1')
  } else {
    query.delete('live')
    query.set('seed', now.seed)
  }
  if (link.href === location.href) return
  // Embedded players can be denied history access. Keep the audio running.
  try {
    history.replaceState(history.state, '', link)
  } catch {}
}
function syncTrack() {
  if (!active || ctx.state !== 'running') return
  const clock = listeningTime()
  while (pending.length && clock >= pending[0].when) {
    bar = pending.shift()
    // A worker stall can leave silence between scheduled bars. Anchor the
    // song to the bar reaching the speakers, so silence never counts as music.
    if (!bar.track) {
      now.start = bar.start - bar.offset / SR
      continue
    }
    now = bar.track
    record = now
    updateListeningLink()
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
  status()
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
  adaptive = false
const low = $('#low')
try {
  low.checked = localStorage.getItem('noodle-low') === 'yes'
} catch {}
if (params.has('power')) low.checked = params.get('power') === 'low'
const small = navigator.hardwareConcurrency <= 2 || navigator.deviceMemory <= 2
function status() {
  const conserving = low.checked || small || adaptive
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
  let playing = false
  for (const source of sources) {
    if (source.bus !== bus) continue
    playing = true
    source.stop(when)
  }
  if (!playing) bus.disconnect()
}
// A paused context can still hold several seconds of scheduled audio,
// including the outgoing side of a fade. Never resume it for a new selection.
function discardAudio() {
  const buses = new Set([audible, stream])
  for (const source of sources) {
    buses.add(source.bus)
    source.onended = null
    source.stop()
    source.disconnect()
  }
  sources.clear()
  for (const bus of buses) bus?.disconnect()
  stream = audible = null
  pending = []
}
function fail() {
  generation++
  failed = true
  active = loaded = busy = adaptive = false
  now = bar = request = joining = null
  job?.terminate()
  job = ready = null
  discardAudio()
  if (ctx) {
    ctx.onstatechange = null
    if (ctx.state !== 'closed') ctx.close().catch(() => {})
    ctx = scope = mixer = null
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
  if (!active || !job || busy || !request || ctx.state !== 'running' || ahead - ctx.currentTime >= 6) return
  busy = true
  if (live && request.ch !== undefined) request.liveFrame = utcFrame()
  job.postMessage({ ...request, low: low.checked || small })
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
  const { left, right, id } = data
  let track = data.track
  let start = Math.max(ahead, ctx.currentTime + 0.03)
  let offset = 0
  if (live && !loaded) {
    // Match the wall clock at the speakers, including instrument decoding
    // and synthesis time. Keep the true bar start for the fractional beat.
    joining = track || joining
    const barStart = listeningTime() + (joining.utc + data.bar.offset - utcFrame()) / SR
    const delay = start - barStart
    if (delay < -0.5 || delay > left.length / SR + 1) return rejoinLive()
    if (delay >= left.length / SR - 0.09) return fill()
    start = Math.max(start, barStart)
    offset = start - barStart
    track = joining
    joining = null
  }
  if (adaptive !== data.conserve) {
    adaptive = data.conserve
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
    if (source.bus !== audible && ![...sources].some((other) => other.bus === source.bus)) {
      source.bus.disconnect()
    }
    if (id === generation) {
      syncTrack()
      fill()
    }
  }
  pending.push({
    ...data.bar,
    when: start,
    start: start - offset,
    end: start - offset + buffer.duration,
    track: track && { ...track, start: start - offset - data.bar.offset / SR },
  })
  if (!loaded) {
    const old = audible
    if (old) {
      const t = ctx.currentTime
      if (old.when > t) {
        // A rapid second switch can supersede an intro before its first sample.
        release(old, t)
      } else {
        const level = old.gain.value
        if (old.gain.cancelAndHoldAtTime) old.gain.cancelAndHoldAtTime(t)
        else old.gain.cancelScheduledValues(t)
        old.gain.setValueAtTime(level, t)
        old.gain.linearRampToValueAtTime(0, start + stream.fade)
        release(old, start + stream.fade)
      }
    }
    stream.when = start
    if (old || live) {
      stream.gain.value = 0
      stream.gain.setValueAtTime(0, start)
      stream.gain.linearRampToValueAtTime(1, start + (old ? stream.fade : 0.055))
    }
    audible = stream
    loaded = true
    show()
  }
  source.start(start, offset)
  ahead = start + buffer.duration - offset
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
  if (stream && stream !== audible) stream.disconnect()
  now = bar = request = joining = null
  pending = []
  lastSecond = -1
  loaded = false
  selected = channel
  ahead = 0
  stream = ctx.createGain()
  stream.fade = live || action === 'replay' ? 0.14 : 0.65
  stream.connect(scope)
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
      ctx = new AudioContext({ latencyHint: 'playback' })
      ctx.onstatechange = () => {
        if (ctx.state === 'closed') fail()
        else {
          fill()
          requestDraw()
        }
      }
      mixer = ctx.createGain()
      scope = ctx.createAnalyser()
      scope.fftSize = 1024
      scope.connect(mixer)
      mixer.connect(ctx.destination)
      mixer.gain.value = $('#level').valueAsNumber / 100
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
    now = bar = request = joining = null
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
  const reduced = low.checked || small || adaptive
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
