import { SR } from '../src/shared/stations.js'
import { station } from '../src/radio/playlist.js'
import { identity, successor } from '../src/engine/composition/composer.js'

export function createRenderer(send, time = () => performance.now()) {
  // Retain exactly one compact bank across station changes. The UI transfers
  // each decoded mono buffer once, then drops its reference.
  const bank = {}
  let compose,
    current,
    expensive = 0,
    healthy = 0,
    conserve = false
  const quality = { light: false }
  function receive(data) {
    if (data.bank) {
      const raw = data.samples
      const compact = new Int16Array(raw.length)
      for (let i = 0; i < raw.length; i++)
        compact[i] = Math.round(Math.min(32767, Math.max(-32768, raw[i] * 32768)))
      bank[data.bank] = compact
      return
    }
    quality.light = conserve || !!data.low
    if (data.ch !== undefined) {
      // Next works even on a jacket selected before the first press of Play.
      const seed = data.skip ? successor(identity(data.ch, data.seed)) : data.seed
      compose = station(data.ch, seed, bank, quality, data.liveFrame)
      current = data.id
    }
    if (current !== data.id || !compose) return
    const started = time()
    const block = compose()
    const elapsed = time() - started
    // Compare wall time with playable audio. Ignore ordinary startup costs.
    // Two slow bars or one severe stall enable savings. Use a much slower
    // recovery so the player doesn't flutter between settings under load.
    const fraction = (elapsed * SR) / (1000 * block.left.length)
    if (!data.low && !block.track) {
      expensive = fraction > 0.055 ? expensive + 1 : 0
      healthy = fraction < 0.022 ? healthy + 1 : 0
      if (fraction > 0.16 || expensive >= 2) conserve = true
      else if (healthy >= 16) conserve = false
    }
    block.id = current
    block.light = quality.light
    block.conserve = conserve
    block.ms = elapsed
    send(block)
  }
  return { send: receive, bank }
}
