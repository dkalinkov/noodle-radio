import type { RecordId, StationId } from '../../shared/music.js'
import { songInfo } from '../../shared/song.js'

const day = 86400000
// Edition 1 is Jan 1, 2020 in Tokyo. This is independent of the shop's lighting.
const epoch = Date.UTC(2020, 0, 1)
const tokyoOffset = 9 * 3600000
const firstSeed = 0xda110000
const rotation: StationId[] = [3, 4, 5, 0, 1, 2]

export function today(time = Date.now()) {
  return Math.floor((time + tokyoOffset - epoch) / day) + 1
}

export function untilMidnight(now = Date.now()) {
  const intoDay = (((now + tokyoOffset) % day) + day) % day
  return day - intoDay
}

export function dateOf(edition: number) {
  return new Date(epoch + (edition - 1) * day).toISOString().slice(0, 10)
}

function channelOf(edition: number) {
  return rotation[(edition - 1) % rotation.length]
}

export function special(edition: number) {
  return songInfo(channelOf(edition), firstSeed + edition)
}

// A daily pressing can be recognized by a plain station/seed pair, even
// after it travels through a tape, the saved shelf or a seeded link.
export function editionOf({ channel, seed }: RecordId) {
  const edition = seed - firstSeed
  if (edition > 0 && edition <= today() && channel === channelOf(edition)) return edition
}

export function dailyLink(hash: string) {
  const current = today()
  if (hash === '#daily' && current > 0) return current
  if (!/^#daily=\d{4}-\d\d-\d\d$/.test(hash)) return
  const date = hash.slice(7)
  const edition = (Date.parse(date) - epoch) / day + 1
  if (edition > 0 && edition <= current && dateOf(edition) === date) return edition
}

export const stampKey = 'noodle-stamps-v1'
const maxEdition = 100000

export function stampBook() {
  const pending = new Set<number>()
  let saved = new Set<number>()
  let future = new Set<number>()
  function read() {
    let raw
    try {
      raw = localStorage.getItem(stampKey)
    } catch {
      return saved
    }
    saved = new Set(pending)
    future = new Set()
    try {
      const entries: unknown = JSON.parse(raw ?? '[]')
      if (Array.isArray(entries)) {
        const current = today()
        for (const n of entries) {
          if (!Number.isInteger(n) || n <= 0 || n > maxEdition) continue
          if (n <= current) saved.add(n)
          else future.add(n)
        }
      }
    } catch {
      // Ignore damaged data while keeping stamps earned in this tab.
    }
    saved = new Set([...saved].sort((a, b) => a - b))
    return saved
  }
  function collect(edition: number) {
    read()
    saved.add(edition)
    pending.add(edition)
    const all = [...new Set([...saved, ...future])].sort((a, b) => a - b)
    try {
      localStorage.setItem(stampKey, JSON.stringify(all))
      pending.clear()
    } catch {
      // Retry with the next stamp, as with saved records.
    }
  }
  return { read, collect, temporary: () => pending.size > 0 }
}
