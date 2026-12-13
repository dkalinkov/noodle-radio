import type { Transport } from '../../audio/transport.js'
import { sameMix, type BandMix, type Beat } from '../../shared/band.js'
import { $ } from '../../shared/dom.js'
import { attackOffset, SR } from '../../shared/stations.js'

const names = { kick: 'Kick', snare: 'Snare', hat: 'Hi-hat' }
const instrument = {
  piano: 'Piano',
  guitar: 'Guitar',
  tenor: 'Tenor sax',
  vibes: 'Vibraphone',
  clav: 'Clavinet',
  wurli: 'Wurlitzer',
  pianet: 'Pianet',
  bass: 'Electric bass',
  upright: 'Upright bass',
}

export function bandControls(player: Transport) {
  const dialog = $<HTMLDialogElement>('#band')
  const opener = $('#band-open')
  const play = $('#band-play')
  const reset = $<HTMLButtonElement>('#band-reset')
  const status = $('#band-status')
  const pads = $('#pads')
  let station = player.selected
  let beat: Beat
  let starter: Beat

  function part<T extends keyof BandMix>(
    key: T,
    label: string,
    voices: Extract<BandMix[T], keyof typeof instrument>[],
  ) {
    const row = document.createElement('div')
    const toggle = document.createElement('button')
    const select = document.createElement('select')
    toggle.textContent = label
    toggle.setAttribute('role', 'switch')
    toggle.setAttribute('aria-checked', 'true')
    select.setAttribute('aria-label', label + (key === 'drums' ? ' rhythm' : ' instrument'))
    select.add(new Option('Original', ''))
    for (const voice of voices) select.add(new Option(instrument[voice], voice))
    if (key === 'drums') select.add(new Option('My beat', 'custom'))
    row.dataset.part = key
    row.append(toggle, select)
    $('#parts').appendChild(row)
    toggle.onclick = () => {
      toggle.setAttribute('aria-checked', String(toggle.getAttribute('aria-checked') !== 'true'))
      apply()
    }
    select.onchange = () => {
      toggle.setAttribute('aria-checked', 'true')
      apply()
    }
    return {
      select,
      toggle,
      value(): BandMix[T] {
        if (toggle.getAttribute('aria-checked') === 'false') return 'off'
        return (select.value === 'custom' ? beat : select.value || undefined) as BandMix[T]
      },
    }
  }

  const lead = part('lead', 'Lead', ['guitar', 'tenor', 'piano', 'vibes', 'wurli', 'clav'])
  const chords = part('chords', 'Chords', ['piano', 'wurli', 'pianet', 'guitar', 'clav'])
  const bass = part('bass', 'Bass', ['bass', 'upright'])
  const drums = part('drums', 'Drums', [])
  const counts = Array.from({ length: 8 }, (_, i) => {
    const label = document.createElement('span')
    label.textContent = i % 2 ? '&' : String(1 + i / 2)
    label.setAttribute('aria-hidden', 'true')
    pads.appendChild(label)
    return label
  })
  const buttons = (Object.keys(names) as (keyof Beat)[]).flatMap((key) => {
    const label = document.createElement('strong')
    label.textContent = names[key]
    pads.appendChild(label)
    return counts.map((_, i) => {
      const button = document.createElement('button')
      button.dataset.drum = key
      button.setAttribute('aria-label', names[key] + (i % 2 ? ' after beat ' : ' on beat ') + (1 + (i >> 1)))
      button.onclick = () => edit({ ...beat, [key]: beat[key] ^ (1 << i) })
      pads.appendChild(button)
      return { button, key, i }
    })
  })

  pads.onkeydown = (event) => {
    const current = buttons.findIndex(({ button }) => button === event.target)
    const arrows: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -8, ArrowDown: 8 }
    const delta = arrows[event.key]
    if (current < 0 || !delta) return
    event.preventDefault()
    buttons[current + delta]?.button.focus()
  }

  function paint() {
    for (const { button, key, i } of buttons)
      button.setAttribute('aria-pressed', String(!!(beat[key] & (1 << i))))
    const looping = drums.value() === beat
    pads.classList.toggle('preview', !looping)
    $('.beat-heading strong').textContent = looping ? 'Your drum loop' : 'Try a beat'
    $('#beat-help').textContent = looping
      ? 'Choose Original under Drums to bring the drummer back.'
      : 'Tap a pad to start your own drum loop.'
    const changed = Object.values(player.mix).some(Boolean)
    opener.classList.toggle('edited', changed)
    opener.title = changed ? 'Play with the band · Custom mix' : 'Play with the band'
    reset.disabled = !changed && beat === starter
  }
  function apply() {
    player.setMix({ lead: lead.value(), chords: chords.value(), bass: bass.value(), drums: drums.value() })
    paint()
    update()
  }
  function edit(pattern: Beat) {
    beat = pattern
    drums.select.value = 'custom'
    drums.toggle.setAttribute('aria-checked', 'true')
    apply()
  }
  function original() {
    for (const { select, toggle } of [lead, chords, bass, drums]) {
      select.value = ''
      toggle.setAttribute('aria-checked', 'true')
    }
    beat = starter = { kick: station === 5 ? 0x55 : 0x11, snare: 0x44, hat: station === 5 ? 0xaa : 0xff }
  }
  reset.onclick = () => {
    original()
    apply()
  }
  $('#clear-beat').onclick = () => edit({ kick: 0, snare: 0, hat: 0 })
  play.onclick = () => player.toggle()
  opener.onclick = () => {
    dialog.showModal()
    update()
  }

  let step = -1
  function tick(clock?: number, moving = false) {
    if (!dialog.open) return
    const bar = player.audio?.bar
    const queued = bar && !sameMix(bar.mix, player.mix)
    const text = player.failed
      ? 'Tap Play to retry'
      : player.active && !player.loaded
        ? 'Tuning in…'
        : queued
          ? 'Changes next bar'
          : player.record.tempo +
            ' BPM' +
            (player.live ? ' · Live' : player.active ? ' · Playing' : ' · Paused')
    if (text !== status.textContent) status.textContent = text
    if (clock === undefined && player.active && bar) return
    let index = -1
    if (moving && bar && clock !== undefined && clock < bar.end) {
      index = Math.floor(((clock - bar.start - attackOffset) * SR * 8) / bar.frames)
      if (index < 0 && bar.index > 0) index = 7
    }
    if (step === index) return
    counts[step]?.classList.remove('beat-now')
    counts[index]?.classList.add('beat-now')
    step = index
  }

  function update() {
    if (station !== player.selected) {
      station = player.selected
      if (!player.tape || sameMix(player.mix, {})) {
        original()
        paint()
      }
    }
    if (!dialog.open) return
    $('#band-song').textContent = player.record.title
    play.classList.toggle('listening', player.active)
    play.setAttribute('aria-label', player.active ? 'Pause' : player.live ? 'Play live' : 'Play')
    tick()
  }
  original()
  paint()
  return { update, tick }
}
