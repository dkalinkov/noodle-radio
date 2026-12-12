// Leave five seconds for long notes and room tails, without allocating
// more scratch buffers as the session progresses.
export function carry(bus, frames) {
  bus.copyWithin(0, frames)
  bus.fill(0, bus.length - frames)
}
