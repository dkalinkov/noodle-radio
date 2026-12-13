import { shareLink } from '../controls/links.js'
import { $ } from '../../shared/dom.js'
import type { SongInfo } from '../../shared/music.js'
import { dailyLink, dateOf, editionOf, special, stampBook, stampKey, today, untilMidnight } from './daily.js'
import { seal } from './stamp.js'

const date = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const perPage = 6

export function stampCard(
  open: (record: SongInfo) => void,
  inspect: (record: SongInfo) => void,
  keep: () => void,
) {
  const book = stampBook()
  const board = $<HTMLButtonElement>('#daily-open')
  const card = $('#stamp-card')
  const stamps = $('#stamps')
  const collect = $('#stamp-today')
  const previous = $<HTMLButtonElement>('#older-stamps')
  const next = $<HTMLButtonElement>('#newer-stamps')
  const note = $('#stamp-note')
  const copy = $('#daily-copy')
  const link = $<HTMLInputElement>('#daily-url')
  let viewing: number | undefined
  let page = 0
  let earned = new Set<number>()

  function mark() {
    const stamped = earned.has(today())
    board.classList.toggle('stamped', stamped)
    board.setAttribute(
      'aria-label',
      stamped ? 'Daily Special and stamp card · stamped today' : 'Daily Special and stamp card',
    )
    board.title = stamped ? 'Daily Special · stamped today' : 'Daily Special · collect today’s stamp'
  }

  function browse(edition: number) {
    inspect(special(edition))
    $('#record-play').focus({ preventScroll: true })
    $('#crate').scrollTop = 0
  }

  function render(fresh = false) {
    if (!viewing) return
    const list = [...earned]
    const isToday = viewing === today()
    const stamped = earned.has(viewing)
    const available = isToday && !stamped
    const last = Math.floor(Math.max(0, list.length - (available ? 0 : 1)) / perPage)
    const active = document.activeElement
    const focusedEdition =
      active instanceof HTMLButtonElement && stamps.contains(active) ? active.dataset.edition : undefined
    const lostControl =
      (active === collect && !available) || (active === $('#back-today') && isToday) ? active : undefined
    page = Math.min(page, last)
    collect.hidden = !available
    $('#save-record').hidden = available
    $('#back-today').hidden = isToday
    $('#stamp-count').textContent = list.length + (list.length === 1 ? ' stamp' : ' stamps')
    previous.hidden = next.hidden = last === 0
    previous.disabled = page === 0
    next.disabled = page === last
    note.textContent = book.temporary()
      ? 'Storage unavailable. New stamps last only in this tab.'
      : available
        ? 'Stamp your card to save today’s record. A new one arrives at midnight in Tokyo.'
        : isToday
          ? 'Stamped today! Come back after midnight in Tokyo.'
          : 'Only today’s special earns a stamp.'
    stamps.replaceChildren()
    for (let i = 0; i < perPage; i++) {
      const index = page * perPage + i
      const edition = list[index]
      if (!edition) {
        const blank = document.createElement('span')
        blank.textContent = String(index + 1).padStart(2, '0')
        blank.setAttribute('aria-hidden', 'true')
        stamps.append(blank)
        continue
      }
      const record = special(edition)
      const entry = document.createElement('button')
      entry.dataset.edition = String(edition)
      entry.title = record.title + ' · ' + date.format(Date.parse(dateOf(edition)))
      entry.setAttribute('aria-label', 'Open ' + entry.title)
      entry.setAttribute('aria-current', String(edition === viewing))
      entry.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true" style="rotate:${((edition * 7) % 21) - 10}deg">${seal(record.channel)}</svg>`
      if (fresh && edition === viewing) entry.classList.add('fresh')
      entry.onclick = () => browse(edition)
      stamps.append(entry)
    }
    if (!fresh && card.closest('dialog[open]') && !$('#records').hidden) {
      if (focusedEdition) {
        const match = [...stamps.querySelectorAll('button')].find(
          (item) => item.dataset.edition === focusedEdition,
        )
        const target = match ?? stamps.querySelector('button') ?? $<HTMLElement>('#record-play')
        target.focus({ preventScroll: true })
      } else if (lostControl === collect) {
        $('#save-record').focus({ preventScroll: true })
      } else if (lostControl) {
        $('#record-play').focus({ preventScroll: true })
      }
    }
  }

  function show(record: SongInfo) {
    viewing = editionOf(record)
    card.hidden = copy.hidden = $('#edition').hidden = !viewing
    link.hidden = true
    collect.hidden = true
    $('#save-record').hidden = false
    if (!viewing) return
    $('#edition').textContent =
      'Daily Special № ' + String(viewing).padStart(4, '0') + ' · ' + date.format(Date.parse(dateOf(viewing)))
    earned = book.read()
    mark()
    const index = [...earned].indexOf(viewing)
    page = Math.floor((index < 0 ? earned.size : index) / perPage)
    render()
  }

  function flip(by: number) {
    page += by
    render()
    if (previous.disabled) next.focus()
    else if (next.disabled) previous.focus()
  }
  previous.onclick = () => flip(-1)
  next.onclick = () => flip(1)
  $('#back-today').onclick = () => {
    const current = today()
    if (current > 0) browse(current)
  }
  collect.onclick = () => {
    if (!viewing || viewing !== today()) return refresh()
    book.collect(viewing)
    keep()
    earned = book.read()
    page = Math.floor([...earned].indexOf(viewing) / perPage)
    mark()
    render(true)
    stamps.querySelector<HTMLButtonElement>('button[aria-current="true"]')?.focus()
  }
  copy.onclick = async () => {
    if (!viewing) return
    const edition = viewing
    const url = shareLink('daily=' + dateOf(edition))
    try {
      await navigator.clipboard.writeText(url)
      if (viewing === edition) note.textContent = 'Link copied.'
    } catch {
      if (viewing !== edition) return
      link.value = url
      link.hidden = false
      link.select()
      note.textContent = 'Copy the selected link to share this record.'
    }
  }

  board.onclick = () => {
    const current = today()
    if (current > 0) open(special(current))
  }
  function fromLink() {
    const edition = dailyLink(location.hash)
    const modal = document.querySelector('dialog[open]')
    if (edition && (!modal || modal === card.closest('dialog'))) open(special(edition))
  }
  window.addEventListener('hashchange', fromLink)
  window.addEventListener('pageshow', fromLink, { once: true })

  // Keep the inspected record pinned even across Tokyo midnight. Only
  // eligibility changes. Leave the transport and the shop clock alone.
  function refresh() {
    earned = book.read()
    mark()
    if (card.closest('dialog[open]')) render()
  }
  window.addEventListener('storage', (e) => {
    if (e.key === stampKey || e.key === null) refresh()
  })
  let timer: number | undefined
  function schedule() {
    clearTimeout(timer)
    if (document.hidden) return
    board.hidden = today() < 1
    refresh()
    timer = setTimeout(schedule, untilMidnight())
  }
  document.addEventListener('visibilitychange', schedule)
  window.addEventListener('pageshow', schedule)
  schedule()
  return show
}
