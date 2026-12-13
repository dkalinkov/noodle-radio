import { $ } from '../../shared/dom.js'

// Keep the checkbox usable for this visit even if storage is blocked.
function preference(id: string) {
  const input = $<HTMLInputElement>('#' + id)
  const key = 'noodle-' + id
  try {
    input.checked = localStorage.getItem(key) === 'yes'
  } catch {}
  input.addEventListener('change', () => {
    try {
      localStorage.setItem(key, input.checked ? 'yes' : 'no')
    } catch {}
  })
  return input
}

export const stationLooks = preference('station-looks')
export const low = preference('low')
