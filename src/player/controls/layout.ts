import { $ } from '../../shared/dom.js'
const ui = $('#panel')
function resize() {
  const w = document.documentElement.clientWidth,
    h = document.documentElement.clientHeight,
    phone = w / h < 1.04
  ui.classList.toggle('phone', phone)
  const xs = phone ? 440 : 1440,
    ys = phone ? 882 : 900
  // Keep the bottom controls on screen down to a 320 × 568 phone.
  const z = Math.min(w / xs, Math.max(h / ys, phone ? 0.64 : 0))
  document.documentElement.style.setProperty('--scale', String(z))
  ui.style.left = (w - xs * z) / 2 + 'px'
  ui.style.top = Math.max((h - ys * z) / 2, 0) + 'px'
  document.body.style.height = Math.max(h, Math.ceil(ys * z)) + 'px'
}
resize()
window.addEventListener('resize', resize)
