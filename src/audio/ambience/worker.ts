import { makeLoop, type Sound } from './scenes.js'

self.onmessage = ({ data }: MessageEvent<Sound>) => {
  const loop = makeLoop(data, Math.floor(Math.random() * 4294967296))
  self.postMessage(loop, [loop.left.buffer, loop.right.buffer])
}
