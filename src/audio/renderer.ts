import type { AudioBlock, BankName, RenderedBar, WorkerRequest } from '../shared/messages.js'
import { SR } from '../shared/stations.js'
import { station } from '../radio/playlist.js'
import { identity, successor } from '../engine/composition/composer.js'

type CompactBank = Record<BankName, Int16Array>
function complete(bank: Partial<CompactBank>): bank is CompactBank {
  return !!(bank.keys && bank.touch && bank.notes && bank.dust)
}

export function createRenderer(send: (block: RenderedBar) => void, time = () => performance.now()) {
  // Retain exactly one compact bank across station changes. The UI transfers
  // each decoded mono buffer once, then drops its reference.
  const bank: Partial<CompactBank> = {}
  let compose: (() => AudioBlock) | undefined,
    current: number | undefined,
    expensive = 0,
    healthy = 0,
    conserve = false
  const quality = { light: false }
  function receive(data: WorkerRequest) {
    if ('bank' in data) {
      const raw = data.samples
      const compact = new Int16Array(raw.length)
      for (let i = 0; i < raw.length; i++)
        compact[i] = Math.round(Math.min(32767, Math.max(-32768, raw[i] * 32768)))
      bank[data.bank] = compact
      return
    }
    quality.light = conserve || !!data.low
    if ('ch' in data) {
      if (!complete(bank)) throw Error('Instrument banks are still loading')
      // Next works even on a jacket selected before the first press of Play.
      const seed = data.skip ? successor(identity(data.ch, data.seed)) : data.seed
      compose = station(data.ch, seed, bank, quality, data.liveFrame, data.mix, data.after, data.tape)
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
    if (!data.low && !block.track && !('after' in data)) {
      expensive = fraction > 0.055 ? expensive + 1 : 0
      healthy = fraction < 0.022 ? healthy + 1 : 0
      if (fraction > 0.16 || expensive >= 2) conserve = true
      else if (healthy >= 16) conserve = false
    }
    send({ ...block, id: current, light: quality.light, conserve, ms: elapsed })
  }
  return { send: receive, bank }
}
