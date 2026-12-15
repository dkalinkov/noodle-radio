import { dailyLink, special } from '../collection/daily.js'
import { readTape, tapeKey } from '../collection/tape.js'
import type { Mixtape, SongInfo } from '../../shared/music.js'
import { route, routeId } from '../../shared/routes.js'

export const params = new URLSearchParams(location.search)
const station = routeId(params.get('station'))
const initial = params.get('seed')
export const initialTape = readTape(location.hash.slice(1))
const daily = dailyLink(location.hash)
const first = initialTape?.tracks[0] ?? (daily ? special(daily) : undefined)
export const selected = first?.channel ?? station ?? 3
export const seed =
  first?.seed ??
  (station !== undefined && initial && /^\d{1,10}$/.test(initial) && Number(initial) < 4294967296
    ? Number(initial)
    : null)
export const live = seed === null && params.get('live') === '1'

export async function copyLink(
  fragment: string,
  input: HTMLInputElement,
  stillCurrent: () => boolean,
  report: (message: string) => void,
  item: string,
) {
  const base = /^https?:$/.test(location.protocol)
    ? location.origin + location.pathname
    : 'https://noodle.ntropic-labs.com/'
  const url = base + '#' + fragment
  try {
    await navigator.clipboard.writeText(url)
    if (stillCurrent()) report('Link copied.')
  } catch {
    if (!stillCurrent()) return
    input.value = url
    input.hidden = false
    input.select()
    report('Copy the selected link to share ' + item + '.')
  }
}

// Keep listening links current, including worker-selected skips. Leave a
// fresh unseeded session random on reload until the listener goes live.
export function updateListeningLink(now: SongInfo, live: boolean, tape?: Mixtape) {
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return
  const link = new URL(location.href)
  const query = link.searchParams
  if (tape) {
    query.delete('seed')
    query.delete('station')
    query.delete('live')
    link.hash = tapeKey(tape)
  } else {
    if (link.hash.startsWith('#tape=') || link.hash === '#mixtapes' || dailyLink(link.hash)) link.hash = ''
    else if (!live && !query.has('seed') && query.get('live') !== '1') return
    query.set('station', route[now.channel])
    if (live) {
      query.delete('seed')
      query.set('live', '1')
    } else {
      query.delete('live')
      query.set('seed', String(now.seed))
    }
  }
  if (link.href === location.href) return
  // Embedded players can be denied history access. Keep the audio running.
  try {
    history.replaceState(history.state, '', link)
  } catch {}
}
