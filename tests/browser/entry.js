// Expose live state for Playwright only in the instrumented build.
import { player, display } from '../../src/player/main.js'
import { $ } from '../../src/shared/dom.js'
import { low } from '../../src/player/controls/preferences.js'
import { SR } from '../../src/shared/stations.js'
import { broadcastAt } from '../../src/radio/broadcast.js'
import { url, loadInstruments } from '../../src/audio/banks.js'
import { utcFrame } from '../../src/audio/scheduler.js'

const state = {
  $,
  low,
  SR,
  broadcastAt,
  url,
  loadInstruments,
  utcFrame,
  ui: $('#panel'),
  toggle: $('.control'),
  timeline: $('.timeline'),
  controls: [...document.querySelectorAll('nav button')],
  mascot: display.mascot,
  syncTrack: () => player.syncTrack(),
  observeClock(callback) {
    const sync = player.syncTrack.bind(player)
    player.syncTrack = () => {
      const time = sync()
      callback(time)
      return time
    }
  },
  listeningTime: () => player.audio.listeningTime(),
}
for (const name of ['selected', 'generation', 'busy', 'active', 'live', 'ready', 'job', 'loaded']) {
  Object.defineProperty(state, name, { get: () => player[name] })
}
for (const name of ['ctx', 'scope', 'mixer', 'sources', 'ahead', 'now', 'bar', 'pending', 'audible']) {
  Object.defineProperty(state, name, { get: () => player.audio?.[name] })
}
Object.defineProperties(window, Object.getOwnPropertyDescriptors(state))
