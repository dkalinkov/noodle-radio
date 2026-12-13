import type { StationId } from '../../shared/music.js'

// Six little rubber seals, shared by the stamp book and the foil on the sleeve.
const designs = [
  // Sunset Express
  'M12 37H52M17 43H36M42 43H47M25 49H39M19 36A13 13 0 0 1 45 36M32 13V18M16 20L20 24M48 20L44 24M13 29L15 30M51 29L49 30',
  // Night Market
  'M26 14H38V18H26ZM25 18Q10 30 25 43H39Q54 30 39 18M26 43V47H38V43M32 47V52M20 25H44M20 36H44M23 30.5H41',
  // Last Train
  'M18 38V21Q18 15 24 15H40Q46 15 46 21V38Q46 43 41 43H23Q18 43 18 38ZM19 23H45M19 34H45M32 24V33M23 38H25M39 38H41M25 43L19 51M39 43L45 51M23 48H41',
  // Lo-fi
  'M13 29H51Q49 42 39 45H25Q15 42 13 29ZM26 45V49H38V45M22 23C26 19 18 19 22 15M31 23C36 18 26 18 31 12M39 29L49 15M43 29L53 20M24 35V36M40 35V36M29 38Q32 41 35 38',
  // Vaporwave
  'M13 47Q28 40 51 47M28 43Q36 33 33 24M33 24Q22 12 13 27Q25 23 33 24Q23 23 21 36Q28 28 33 24Q44 22 46 37Q37 27 33 24Q45 13 53 24Q44 22 33 24Q27 11 39 12Z',
  // Techno Funk
  'M51 32A19 19 0 1 1 13 32A19 19 0 1 1 51 32ZM42 32A10 10 0 1 1 22 32A10 10 0 1 1 42 32ZM18 30Q19 22 27 19M46 34Q45 42 37 45M29 30V31M35 30V31M30 35Q32 37 34 35',
]

export function seal(channel: StationId) {
  return `<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="32" cy="32" r="29" stroke-width="3.5"/>
    <circle cx="32" cy="32" r="25" stroke-dasharray="14 2 32 1"/>
    <path d="${designs[channel]}" stroke-width="3"/>
  </g>`
}
