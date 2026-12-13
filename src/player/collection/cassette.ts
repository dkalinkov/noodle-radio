import type { Mixtape } from '../../shared/music.js'
import { tapeKey } from './tape.js'

const colors = ['#ff9577', '#9cdae9', '#b6a3fa', '#fda9c5', '#86d7bd', '#ffce50']

let pen: CanvasRenderingContext2D | null

function reel(x: number) {
  return `<g transform="translate(${x} 117)">
    <circle r="26" fill="#160f0a"/><circle r="21" fill="var(--paper)"/>
    <circle r="13" fill="#160f0a" stroke-dasharray="5 8.61" stroke-width="8" stroke="var(--paper)"/>
  </g>`
}

// The printed shell, stripe order and catalogue number follow the tape's contents.
export function cassette(tape: Mixtape) {
  let hash = 0
  for (const c of tapeKey(tape)) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0
  const shell = colors[hash % colors.length]
  const stripes = tape.tracks.length ? tape.tracks.map((t) => colors[t.channel]) : colors
  const art = document.createElement('div')
  art.className = 'cassette'
  art.setAttribute('aria-hidden', 'true')
  art.innerHTML = `<svg viewBox="0 0 400 258" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round">
    <rect x="4" y="9" width="392" height="246" rx="20" fill="var(--ink)"/>
    <rect x="4" y="3" width="392" height="245" rx="20" fill="${shell}"/>
    <rect x="23" y="22" width="354" height="170" rx="12" fill="var(--paper)"/>
    <path d="M25 72H375V163H25Z" fill="${colors[((hash % 6) + 2) % 6]}" stroke="none"/>
    <path d="M24 99H376M24 119H376M24 139H376" stroke="var(--paper)" stroke-width="10"/>
    <path d="M24 72H376M24 163H376" stroke-width="3"/>
    <rect x="69" y="81" width="262" height="72" rx="36" fill="${shell}"/>
    ${reel(108)}${reel(292)}
    <rect x="149" y="97" width="102" height="40" rx="6" fill="var(--ink)"/>
    <path d="M185 100Q194 117 185 134H235Q228 117 235 100Z" fill="var(--paper)" stroke="none"/>
    <path d="M168 125V109M181 122V112M194 122V112M207 122V112M220 122V112M233 125V109" stroke="${shell}" stroke-width="3"/>
    <path d="M61 247L76 205H324L339 247Z" fill="${shell}"/>
    <g fill="var(--ink)">
      <circle cx="102" cy="228" r="8"/><circle cx="298" cy="228" r="8"/>
      <rect x="139" y="218" width="14" height="12" rx="3"/><rect x="247" y="218" width="14" height="12" rx="3"/>
    </g>
    ${[
      [16, 16],
      [384, 16],
      [16, 234],
      [384, 234],
      [200, 227],
    ]
      .map(
        ([x, y]) => `<g transform="translate(${x} ${y})" stroke-width="2.5">
      <circle r="7" fill="var(--paper)"/><path d="M-3 -3L3 3M-3 3L3 -3"/>
    </g>`,
      )
      .join('')}
    <g fill="var(--ink)" stroke="none" font-family="Archivo" font-size="13" font-weight="850" letter-spacing="1.5">
      <text x="36" y="182">NOODLE RADIO</text>
      <text x="365" y="182" text-anchor="end">NR–${hash.toString(16).padStart(5, '0').slice(-5).toUpperCase()}</text>
      ${stripes.map((color, i) => `<rect x="${162 + (82 * i) / stripes.length}" y="170" width="${82 / stripes.length}" height="14" fill="${color}"/>`).join('')}
      <text class="tape-label" x="182" y="58" text-anchor="middle" letter-spacing="0" font-family="Bric" font-size="30"/>
    </g>
    <g transform="translate(345 48) rotate(12)" stroke-width="3.5" stroke-linecap="round">
      <circle r="19" fill="var(--butter)"/><path d="M-6 -7V-3M5 -7V-3M-10 3Q0 17 10 3" fill="none"/>
    </g>
  </svg>`
  const label = art.querySelector('text.tape-label')!
  label.textContent = tape.name || 'My mixtape'
  // Measure the label using the bundled font, including wide glyphs in short names.
  function fit() {
    pen ??= document.createElement('canvas').getContext('2d')
    if (pen) pen.font = '800 30px Bric'
    if (pen && pen.measureText(label.textContent).width > 272) {
      label.setAttribute('textLength', '272')
      label.setAttribute('lengthAdjust', 'spacingAndGlyphs')
    } else {
      label.removeAttribute('textLength')
      label.removeAttribute('lengthAdjust')
    }
  }
  fit()
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(fit)
  return art
}
