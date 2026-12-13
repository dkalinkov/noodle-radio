import { shareLink } from '../controls/links.js'
import type { Transport } from '../../audio/transport.js'
import { $ } from '../../shared/dom.js'
import type { Mixtape, RecordId } from '../../shared/music.js'
import { channels } from '../../shared/stations.js'
import { songInfo } from '../../shared/song.js'
import { cassette } from './cassette.js'
import { maxTracks, readTape, tapeKey, tapeLibrary } from './tape.js'

const button = (id: string) => $<HTMLButtonElement>('#' + id)

export function mixtapes(player: Transport, records: () => RecordId[], openCrate: () => void) {
  const crate = $<HTMLDialogElement>('#crate')
  const panel = $('#tapes')
  const name = $<HTMLInputElement>('#tape-name')
  const link = $<HTMLInputElement>('#tape-link')
  const note = $('#tape-note')
  const tracks = $('#tape-tracks')
  const library = tapeLibrary()
  let viewing: Mixtape | undefined
  let draft: Mixtape | undefined
  let kept = false
  let adding = false
  let confirming = false

  function status(message = '') {
    note.textContent =
      message || (library.temporary() ? 'Changes last only in this tab. Copy a link to keep this tape.' : '')
  }

  function panelMode(tapes: boolean) {
    panel.hidden = !tapes
    $('#records').hidden = tapes
    $('#crate-title').textContent = tapes ? 'Mixtapes' : 'Record crate'
    $('#open-tapes span').textContent = tapes ? 'Records' : 'Mixtapes'
    crate.scrollTop = 0
  }

  function show(tape?: Mixtape) {
    panelMode(true)
    viewing = tape
    draft = undefined
    kept = false
    adding = confirming = false
    if (!tape) return edit()
    $('#tape-editor').hidden = true
    $('#tape-player').hidden = false
    link.hidden = true
    $('#cassette').replaceChildren(cassette(tape))
    $('#tape-title').textContent = tape.name
    button('remove-tape').textContent = 'Remove'
    const saved = library.read()
    kept = saved.has(tapeKey(tape))
    button('keep-tape').hidden = kept
    button('remove-tape').hidden = !kept
    $('#tape-library').hidden = false
    const shelf = $('#tape-shelf')
    shelf.replaceChildren()
    for (const item of [...saved.values()].reverse()) {
      const entry = document.createElement('button')
      entry.append(cassette(item), item.name)
      entry.setAttribute('aria-current', String(tapeKey(item) === tapeKey(tape)))
      entry.onclick = () => {
        show(item)
        button('play-tape').focus({ preventScroll: true })
      }
      shelf.append(entry)
    }
    if (!saved.size) shelf.textContent = 'Save this tape to keep it in your crate.'
    status()
    list()
  }

  function edit() {
    const first = records()[0]
    draft = viewing
      ? { name: viewing.name, tracks: [...viewing.tracks] }
      : { name: songInfo(first.channel, first.seed).title + ' Mix', tracks: [first] }
    name.value = draft.name
    $('#tape-player').hidden = $('#tape-library').hidden = true
    $('#tape-editor').hidden = false
    preview()
    list()
  }

  function preview() {
    if (!draft) return
    draft.name = name.value.trim()
    $('#cassette').replaceChildren(cassette(draft))
    button('finish-tape').disabled = !draft.tracks.length || !draft.name
  }
  name.oninput = preview

  function action(label: string, path: string, click: () => void) {
    const control = document.createElement('button')
    control.title = label
    control.setAttribute('aria-label', label)
    control.innerHTML = `<svg width="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
    control.onclick = click
    return control
  }

  function list() {
    const tape = draft ?? viewing!
    const count = tape.tracks.length
    const pick = button('pick-records')
    pick.hidden = !draft
    pick.textContent = adding ? 'Done' : 'Add records'
    pick.disabled = !adding && count >= maxTracks
    $('#track-count').textContent = adding
      ? 'Add to tape · ' + count
      : count + (count === 1 ? ' track' : ' tracks')
    tracks.classList.toggle('picking', adding)
    tracks.replaceChildren()
    const rows = adding ? records() : tape.tracks
    if (draft) status()
    if (!count && !adding) tracks.textContent = 'Add a record to start your tape.'
    if (adding && rows.length === 1) status('Save more records in the crate to add them here.')
    if (draft && count === maxTracks) status('Tape full. Remove a track to add another.')
    rows.forEach(({ channel, seed }, i) => {
      const { title } = songInfo(channel, seed)
      const station = channels[channel]
      const row = document.createElement('div')
      row.className = 'tape-row'
      const info = document.createElement('span')
      const detail = document.createElement('small')
      detail.textContent = (station.label || station.name) + (adding && !i ? ' · Selected record' : '')
      info.append(title, detail)
      if (draft && !adding) {
        const move = (offset: number, focus: number) => {
          tape.tracks.splice(i, 1)
          if (offset) tape.tracks.splice(i + offset, 0, { channel, seed })
          preview()
          list()
          const target = tracks.children[Math.min(i + offset, tape.tracks.length - 1)]
          const buttons = target?.querySelectorAll('button')
          const control = buttons?.[focus]
          const next = control && !control.disabled ? control : (buttons?.[1 - focus] ?? pick)
          next.focus()
        }
        const up = action('Move ' + title + ' up', 'M5 15L12 8L19 15', () => move(-1, 0))
        const down = action('Move ' + title + ' down', 'M5 9L12 16L19 9', () => move(1, 1))
        up.disabled = i === 0
        down.disabled = i === count - 1
        row.append(
          info,
          up,
          down,
          action('Remove ' + title, 'M6 6L18 18M6 18L18 6', () => move(0, 2)),
        )
      } else {
        const control = action(
          (adding ? 'Add ' : 'Play ') + title,
          adding ? 'M12 4V20M4 12H20' : 'M7 4L19 12L7 20Z',
          () => {
            if (!adding) return play(i)
            tape.tracks.push({ channel, seed })
            if (tape.tracks.length === maxTracks) adding = false
            preview()
            list()
            if (adding) tracks.querySelectorAll('button')[i].focus()
            else (button('finish-tape').disabled ? name : button('finish-tape')).focus()
          },
        )
        if (adding) {
          const copies = tape.tracks.filter((item) => item.channel === channel && item.seed === seed).length
          if (copies) {
            const badge = document.createElement('b')
            badge.textContent = '×' + copies
            control.prepend(badge)
          }
        }
        control.prepend(info)
        row.append(control)
      }
      tracks.append(row)
    })
    update()
  }

  function update() {
    if (panel.hidden || draft || !viewing) return
    const same = player.tape && tapeKey(player.tape) === tapeKey(viewing)
    for (const [i, row] of [...tracks.children].entries()) {
      const current = !!same && i === player.tapeIndex
      row.classList.toggle('on-tape', current)
      row.querySelector('button')?.setAttribute('aria-current', String(current))
    }
  }

  function play(index: number) {
    player.playTape(viewing!, index)
    crate.close()
  }
  button('play-tape').onclick = () => play(0)
  button('pick-records').onclick = () => {
    adding = !adding
    tracks.scrollTop = 0
    list()
  }
  button('new-tape').onclick = () => {
    show()
    name.select()
  }
  button('edit-tape').onclick = () => {
    edit()
    name.focus()
  }
  button('cancel-tape').onclick = () => {
    const previous = viewing ?? [...library.read().values()].at(-1)
    draft = undefined
    if (previous) show(previous)
    else panelMode(false)
    button('open-tapes').focus()
  }
  function save() {
    const tape = draft ?? viewing!
    library.change(draft && kept ? viewing : undefined, tape)
    show(tape)
    button('play-tape').focus({ preventScroll: true })
  }
  button('finish-tape').onclick = button('keep-tape').onclick = save
  button('remove-tape').onclick = () => {
    if (!confirming) {
      confirming = true
      button('remove-tape').textContent = 'Confirm removal'
      return
    }
    library.change(viewing)
    show([...library.read().values()].at(-1) ?? viewing)
    button('open-tapes').focus()
  }
  button('copy-tape').onclick = async () => {
    const tape = viewing!
    const url = shareLink(tapeKey(tape))
    try {
      await navigator.clipboard.writeText(url)
      if (viewing === tape && !draft) status('Link copied.')
    } catch {
      if (viewing !== tape || draft) return
      link.value = url
      link.hidden = false
      link.select()
      status('Copy the selected link to share your tape.')
    }
  }

  function open(tape?: Mixtape) {
    if (draft && !tape) {
      panelMode(true)
      list()
    } else show(tape ?? player.tape ?? [...library.read().values()].at(-1))
  }
  button('open-tapes').onclick = () => {
    if (panel.hidden) open()
    else panelMode(false)
  }
  function fromLink() {
    const tape = readTape(location.hash.slice(1))
    if (!tape && location.hash !== '#mixtapes') return
    if (!crate.open) {
      if (document.querySelector('dialog[open]')) return
      openCrate()
    }
    open(tape)
    if (tape) button('play-tape').focus({ preventScroll: true })
  }
  window.addEventListener('storage', (event) => {
    if (
      (event.key === library.key || event.key === null) &&
      crate.open &&
      !panel.hidden &&
      !draft &&
      viewing
    ) {
      show(viewing)
    }
  })
  window.addEventListener('hashchange', fromLink)
  window.addEventListener('pageshow', fromLink, { once: true })
  return { update, reset: () => panelMode(false) }
}
