const renderer = createRenderer((block) => {
  self.postMessage(block, [block.left.buffer, block.right.buffer])
})
self.onmessage = ({ data }) => renderer.send(data)
