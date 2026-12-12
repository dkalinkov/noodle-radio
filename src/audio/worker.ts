import type { WorkerRequest } from '../shared/messages.js'
import { createRenderer } from './renderer.js'

const renderer = createRenderer((block) => {
  self.postMessage(block, [block.left.buffer, block.right.buffer])
})
self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => renderer.send(data)
