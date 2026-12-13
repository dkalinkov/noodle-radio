import type { Mixtape, RecordId } from '../../shared/music.js'
import { stationId } from '../../shared/routes.js'

export const maxTracks = 24

// Only the fragment travels between listeners. No audio, account or storage IDs.
export function tapeKey(tape: Mixtape) {
  const songs = tape.tracks.map(({ channel, seed }) => channel + seed.toString(36))
  return new URLSearchParams({ tape: ['1', ...songs].join('.'), name: tape.name }).toString()
}

export function readTape(key: unknown): Mixtape | undefined {
  if (typeof key !== 'string' || key.length > 1024) return
  const fields = new URLSearchParams(key)
  const name = fields.get('name')?.trim()
  const [version, ...songs] = (fields.get('tape') ?? '').split('.')
  if (!name || name.length > 40 || version !== '1' || !songs.length || songs.length > maxTracks) return
  const tracks: RecordId[] = []
  for (const song of songs) {
    if (!/^[0-5][0-9a-z]{1,7}$/.test(song)) return
    const channel = Number(song[0])
    const seed = parseInt(song.slice(1), 36)
    if (!stationId(channel) || seed > 0xffffffff) return
    tracks.push({ channel, seed })
  }
  return { name, tracks }
}

export function shareLink(tape: Mixtape) {
  const base = /^https?:$/.test(location.protocol)
    ? location.origin + location.pathname
    : 'https://noodle.ntropic-labs.com/'
  return base + '#' + tapeKey(tape)
}

// Re-read before each change so additions from another tab survive a save.
// Keep failed writes in this tab and retry them together on the next change.
export function tapeLibrary() {
  const key = 'noodle-tapes-v1'
  const pending = new Map<string, Mixtape | null>()
  let saved = new Map<string, Mixtape>()
  function read() {
    let raw
    try {
      raw = localStorage.getItem(key)
    } catch {
      return saved
    }
    const tapes = new Map<string, Mixtape>()
    try {
      const entries: unknown = JSON.parse(raw ?? '[]')
      if (Array.isArray(entries)) {
        for (const entry of entries) {
          const tape = readTape(entry)
          if (tape) tapes.set(tapeKey(tape), tape)
        }
      }
    } catch {
      // Ignore damaged local data.
    }
    for (const [id, tape] of pending) {
      if (tape) tapes.set(id, tape)
      else tapes.delete(id)
    }
    saved = tapes
    return saved
  }
  function change(previous?: Mixtape, tape?: Mixtape) {
    read()
    if (previous) {
      saved.delete(tapeKey(previous))
      pending.set(tapeKey(previous), null)
    }
    if (tape) {
      saved.set(tapeKey(tape), tape)
      pending.set(tapeKey(tape), tape)
    }
    try {
      localStorage.setItem(key, JSON.stringify([...saved.keys()]))
      pending.clear()
    } catch {
      // Saves and removals are still available while this tab is open.
    }
  }
  return { key, read, change, temporary: () => pending.size > 0 }
}
