import { $ } from '../../shared/dom.js'
import { params } from './links.js'

export const low = $<HTMLInputElement>('#low')
try {
  low.checked = localStorage.getItem('noodle-low') === 'yes'
} catch {}
if (params.has('power')) low.checked = params.get('power') === 'low'
const small =
  navigator.hardwareConcurrency <= 2 || ('deviceMemory' in navigator && Number(navigator.deviceMemory) <= 2)
export const lowPower = () => low.checked || small
export function status(active: boolean, adaptive: boolean) {
  const conserving = lowPower() || adaptive
  $('#panel').classList.toggle('low', conserving)
  $('#mode').textContent = low.checked
    ? 'Fewer layers and less motion'
    : !active
      ? 'Automatic'
      : conserving
        ? 'Automatic · saving power'
        : 'Automatic · full sound'
}
low.addEventListener('change', () => {
  try {
    localStorage.setItem('noodle-low', low.checked ? 'yes' : 'no')
  } catch {}
})
