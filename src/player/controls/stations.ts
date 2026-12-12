import { $ } from '../../shared/dom.js'
import { channels } from '../../shared/stations.js'
import type { StationId } from '../../shared/music.js'

// Show the three newest stations first without renumbering saved song IDs.
const order: StationId[] = [3, 4, 5, 0, 1, 2]

export function stationButtons(select: (id: StationId) => void) {
  const nav = $('nav')
  return order.map((id) => {
    const station = channels[id]
    const button = document.createElement('button')
    button.dataset.id = String(id)
    button.title = station.style
    button.textContent = station.label ?? station.name
    button.onclick = () => select(id)
    nav.appendChild(button)
    return button
  })
}
