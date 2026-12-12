// Playwright observes live bindings only in the instrumented build.
import * as player from '../../src/player/main.js'
for (const name of Object.keys(player)) {
  Object.defineProperty(window, name, { configurable: true, get: () => player[name] })
}
for (const name of ['sources', 'audible', 'ahead', 'pending']) {
  Object.defineProperty(window, name, { get: () => player.audio?.[name] })
}
