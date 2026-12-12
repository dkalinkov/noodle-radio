import type { WorkerRequest } from '../shared/messages.js'
import { createRenderer } from './renderer.js'

const renderer = createRenderer((block) => {
  self.postMessage(block, [block.left.buffer, block.right.buffer])
})
self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  renderer.send(data)
  if ('bank' in data) {
    // The renderer has copied the samples into a compact bank. Release the
    // transferred floats now on browsers that can discard the backing store.
    const raw = data.samples.buffer
    if ('transfer' in raw && typeof raw.transfer === 'function') raw.transfer(0)
  }
}
