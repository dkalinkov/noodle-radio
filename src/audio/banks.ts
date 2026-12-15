import type { LoadBank } from '../shared/messages.js'
import { SR } from '../shared/stations.js'
import { $ } from '../shared/dom.js'

// Decode sequentially, transferring ownership as soon as each bank is ready.
// The active Worker owns all instrument data for the lifetime of the player.
export async function loadInstruments(worker: Worker) {
  // The player is interactive before the inline MP3s have finished arriving.
  // Keep the user's audio gesture, but wait for all four tags before decoding.
  if (document.readyState === 'loading') {
    await new Promise<void>((resolve) =>
      document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
    )
  }
  const decoder = new OfflineAudioContext(1, 1, SR)
  for (const [bank, id] of [
    ['notes', '#takes'],
    ['touch', '#touch'],
    ['keys', '#keys'],
    ['dust', '#dust'],
  ] as const) {
    const packed = atob($(id).textContent.trim())
    const bytes = new Uint8Array(packed.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = packed.charCodeAt(i)
    const audio = await decoder.decodeAudioData(bytes.buffer)
    const samples = audio.getChannelData(0)
    worker.postMessage({ bank, samples } satisfies LoadBank, [samples.buffer])
  }
}
export const url = URL.createObjectURL(new Blob([$('#synthesis').textContent], { type: 'text/javascript' }))
