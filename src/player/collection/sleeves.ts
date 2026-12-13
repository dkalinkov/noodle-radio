import { dateOf, editionOf } from './daily.js'
import { seal } from './stamp.js'
import type { RecordId } from '../../shared/music.js'
import { dice, songInfo } from '../../shared/song.js'
import { channels } from '../../shared/stations.js'

// Each station prints in five spot colors plus paper. All geometry is in
// jacket coordinates, shared by the player, the crate and the print export.
const editions = [
  [
    '18275a ffa494 b26494 f64b34 ffe46e',
    '192968 7bd5eb 387ec0 ff5748 ffd558',
    '311842 ffbd78 dd6078 d33646 fff19b',
  ],
  [
    '331639 ff8b63 b33956 ff342d ffda60',
    '122345 ffa5a0 574785 f53254 ffe292',
    '132f35 ffc146 15847e e93427 fff7ac',
  ],
  [
    '131634 393b84 747ad6 f76574 ffc769',
    '161d33 175372 33948f fc6752 f7e08b',
    '20162d 5c345a a9587a ff7251 ffd884',
  ],
  [
    '1a2442 91cdda 5174aa fa5542 ffd166',
    '39233f f4a8b7 a66592 ea4d36 ffda78',
    '152e36 a1d8b7 478581 f75333 ffc650',
  ],
  [
    '291651 b789fa 6742cc ff53a1 ffea8c',
    '251752 ff99c1 804be0 f84685 82f9ec',
    '1d1859 7ddde5 5e73de ff588e ffea85',
  ],
  [
    '181638 fc5335 6333cc ffa3da ffe743',
    '17132e 84e7be 5c40dc f64b26 ffd441',
    '24133b f3a2eb 9f30dc ff4229 ffea38',
  ],
]

export function sleeveArt({ channel, seed }: RecordId) {
  // A separate stream keeps visual choices independent of the musical draws.
  const { random, pick } = dice(seed ^ Math.imul(channel + 1, 0x9e3779b1))
  const variant = dice(seed ^ 0x1acb92a3).pick([0, 1, 2])
  const n = (a: number, b: number) => a + Math.floor(random() * (b - a + 1))
  const repeat = (count: number, draw: (index: number) => string) =>
    Array.from({ length: count }, (_, i) => draw(i)).join('')
  const [ink, sky, mid, red, gold] = pick(editions[channel])
    .split(' ')
    .map((hex) => '#' + hex)
  const paper = '#fff3d4'
  const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`
  const line = (d: string, stroke: string, weight: number) =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${weight}"/>`
  const dot = (x: number, y: number, r: number, fill: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
  const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
  const group = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`
  const flip = (art: string) => (random() < 0.5 ? group('translate(480 0) scale(-1 1)', art) : art)
  const star = (x: number, y: number, size: number, color: string) =>
    path(
      `M${x} ${y - size}q0 ${size} ${size} ${size}q-${size} 0 -${size} ${size}q0 -${size} -${size} -${size}q${size} 0 ${size} -${size}`,
      color,
    )
  const stars = (count: number, bottom: number) =>
    repeat(count, () => star(n(0, 480), n(135, bottom), n(3, 10), paper))

  function skyline(base: number, color: string) {
    return repeat(16, (i) => {
      const x = i * 31,
        y = base - n(18, 88)
      return (
        rect(x, y, 32, base - y, color) +
        rect(x + 7, y - n(3, 17), 9, 18, color) +
        repeat(n(0, 3), (j) => rect(x + n(3, 17), y + 6 + j * 10, 10, 4, pick([sky, gold, paper])))
      )
    })
  }
  function clouds() {
    return repeat(8, () => {
      const x = n(-120, 450),
        y = n(135, 222),
        w = n(40, 180)
      return rect(x, y, w, 4, paper, 2) + rect(x + w / 3, y - 5, w / 2, 8, paper, 5)
    })
  }

  // A café window, a tuxedo cat and a hot cup. The cat's coat, expression,
  // window lights and the direction of the rain change from record to record.
  function windowSeat() {
    const coat = pick([ink, ink, mid, red])
    const sleeping = random() < 0.55
    const eye = (x: number) =>
      sleeping
        ? line(`M${x - 17} 314q17 16 34 0`, paper, 7)
        : dot(x, 312, 18, gold) + dot(x + 3, 312, 11, ink) + dot(x + 7, 306, 4, paper)
    const cat =
      path(
        'M-10 410Q-9 335 101 339Q83 300 119 269L124 208Q126 198 139 206L180 238Q203 232 227 241L275 212Q288 205 287 220L280 284Q314 361 255 395L247 409Z',
        coat,
      ) +
      path('M136 254L139 224L164 245ZM245 249L273 230L270 267Z', sky) +
      (variant === 1 ? path('M177 240l10 22 5-24 13 33 9-33 10 23 5-19Q202 231 177 240', paper) : '') +
      path('M156 400Q114 372 176 343Q193 334 207 315Q222 342 241 346Q288 367 244 400Z', paper) +
      eye(158) +
      eye(251) +
      path('M195 342Q207 336 219 342L207 353Z', ink) +
      line('M207 352q-8 13-16 4m16-4q8 13 16 4', ink, 4) +
      line('M127 342l-47-10m45 21-45 5M278 342l41-13m-40 24 40 4', paper, 4) +
      path('M38 412Q42 365 123 387Q161 392 155 422H51Z', coat) +
      rect(99, 386, 62, 37, paper, 19) +
      rect(201, 386, 62, 37, paper, 19) +
      line('M121 422v-12m14 12v-12m89 12v-12m14 12v-12', mid, 3)
    const mug =
      line('M406 321Q480 311 454 360Q445 376 420 377', paper, 15) +
      path('M325 306H430L421 385Q418 410 397 410H356Q335 410 333 385Z', red) +
      rect(322, 301, 111, 12, paper, 6) +
      dot(377, 358, 27, paper) +
      star(377, 358, 20, red) +
      line('M366 282c-35-43 35-43 5-94M390 277c-15-22 27-43 11-68', paper, 7)
    return flip(
      dot(n(100, 320), n(196, 225), n(53, 78), gold) +
        skyline(313, mid) +
        rect(0, 310, 480, 88, mid) +
        rect(30, 0, 13, 402, ink) +
        rect(314, 0, 10, 402, ink) +
        (variant === 0
          ? stars(25, 295)
          : line(
              repeat(58, () => `M${n(0, 485)} ${n(130, 343)}l-6 14`),
              paper,
              2,
            )) +
        rect(0, 394, 480, 86, ink) +
        rect(0, 402, 480, 39, mid) +
        cat +
        mug,
    )
  }

  function mall() {
    const x = n(160, 320),
      y = n(212, 224)
    const palm = (at: number, height: number) =>
      group(
        `translate(${at} 319) scale(${height / 160})`,
        path('M-35 5Q-29-92 0-160Q-14-78-15 5Z', ink) +
          repeat(8, (i) =>
            group(
              `translate(0 -155) rotate(${i * 41 - 130}) scale(${n(75, 115) / 100})`,
              path('M0 0Q41-55 95 0L68-6L76-1L56-4L61 1L41-2L45 3Q19-5 0 0', ink),
            ),
          ),
      )
    const floor =
      variant === 0
        ? repeat(4, (i) => {
            const a = [310, 325, 351, 390, 448][i],
              b = [325, 351, 390, 448][i]
            const edge = (j: number, h: number) => x + (j - 10) * ((h - 270) * 0.82)
            return repeat(10, (j) => {
              const k = 2 * j + (i % 2)
              return path(`M${edge(k, a)} ${a}H${edge(k + 1, a)}L${edge(k + 1, b)} ${b}H${edge(k, b)}Z`, mid)
            })
          })
        : line(
            repeat(18, (i) => `M${x} 296L${i * 146 - 980} 492`) +
              'M0 310H480M0 317H480M0 329H480M0 350H480M0 381H480M0 426H480',
            mid,
            3,
          )
    return (
      stars(22, 268) +
      dot(x, y, 83, gold) +
      repeat(7, (i) => rect(x - 96, y - 7 + i * 14, 192, 2 + i, sky)) +
      path('M0 263L83 221L190 274L306 252L403 209L480 243V315H0Z', mid) +
      path('M0 278L109 251L250 301L410 255L480 280V339H0Z', red) +
      rect(0, 308, 480, 172, ink) +
      floor +
      line('M0 310H480', paper, 5) +
      palm(n(39, 93), n(118, 156)) +
      palm(n(410, 472), n(78, 123)) +
      (variant === 2 ? palm(x < 240 ? 340 : 128, 77) : '') +
      star(n(120, 380), 381, 24, paper) +
      star(n(80, 240), 406, 11, gold)
    )
  }

  function afterburn() {
    const x = n(193, 266)
    const eyes = [
      rect(-29, -35, 11, 26, ink, 6) + rect(17, -35, 11, 26, ink, 6),
      rect(-29, -35, 11, 26, ink, 6) + line('M15-17q11-16 21 0', ink, 8),
      path('M-54-29H54L44-7Q23 10 10-8L1-20L-9-8Q-28 10-45-7Z', ink) +
        line('M-25-24l-10 14M37-24l-10 14', paper, 4),
    ][variant]
    const disc =
      dot(0, 0, 151, ink) +
      repeat(6, (i) =>
        line(`M0 -${144 - i * 9}A${144 - i * 9} ${144 - i * 9} 0 0 1 ${144 - i * 9} 0`, mid, 3),
      ) +
      path('M-144 22A146 146 0 0 0-111 94L-54 42L-66 16ZM143-22A146 146 0 0 0 111-94L54-42L66-16Z', paper) +
      dot(0, 0, 73, red) +
      dot(0, 0, 64, gold) +
      dot(0, 0, 10, ink) +
      eyes +
      line('M-34 15Q-2 57 34 15', ink, 9)
    const bolt =
      path('M0 0H63L18 60H47L-43 158L-10 80H-42Z', ink) + path('M6 7H49L5 66H32L-23 125L0 73H-30Z', gold)
    const rays = 12 + variant * 4
    return (
      repeat(rays, (i) =>
        group(`translate(${x} 300) rotate(${(i * 360) / rays})`, path('M0 0L-4 400H74Z', red)),
      ) +
      group(`translate(${x} 283) rotate(${n(-28, 12)})`, disc) +
      group('translate(70 174) rotate(3)', bolt) +
      group('translate(408 399) rotate(190)', bolt) +
      star(383, 167, 35, paper) +
      star(91, 389, 27, paper) +
      star(137, 413, 12, ink)
    )
  }

  function coast() {
    const x = n(115, 344)
    const wheel = dot(0, 0, 31, ink) + dot(0, 0, 17, paper) + dot(0, 0, 11, mid) + dot(0, 0, 6, ink)
    const car =
      path('M7 39H98L157 0H253L305 39L372 47L387 72L381 85H4L0 59Z', ink) +
      path('M111 39L161 6H187L175 39ZM185 39L196 6H249L292 39Z', paper) +
      path('M177 6H186L174 39H135ZM240 6L211 39H203L232 6Z', sky) +
      path('M5 45H298L367 51L381 68H7Z', red) +
      rect(11, 70, 366, 9, red) +
      rect(154, 51, 21, 5, ink) +
      rect(4, 51, 32, 12, gold) +
      rect(339, 55, 33, 8, paper) +
      (variant === 2 ? rect(168, -17, 76, 15, ink, 4) + rect(176, -24, 24, 7, ink, 3) : '') +
      group('translate(72 82)', wheel) +
      group('translate(311 82)', wheel)
    return flip(
      dot(x, 228, 92, gold) +
        clouds() +
        path('M-5 245l103-59 82 48 68-7 32 19 95-58 105 53v61H0Z', mid) +
        rect(0, 256, 480, 100, ink) +
        rect(0, 258, 480, 87, sky) +
        repeat(14, () => rect(n(0, 450), n(266, 325), n(20, 103), n(1, 4), paper)) +
        repeat(9, (i) => rect(x - 54 + n(-22, 22), 261 + 8 * i, n(47, 113), 5, gold)) +
        (variant === 0
          ? group(
              `translate(${x < 240 ? 399 : 66} 286)`,
              path('M-32 0H30L21 8H-16Z', ink) + path('M-25-4H-3V-51ZM2-4H24L2-37Z', paper),
            )
          : '') +
        rect(0, 341, 480, 105, paper) +
        rect(0, 351, 480, 95, mid) +
        line('M0 371H480M0 420H480', paper, 4) +
        group(`translate(${n(19, 72)} 300)`, car) +
        line('M0 343H480', ink, 5),
    )
  }

  function market() {
    function lantern(x: number, y: number, size: number, body: string, emblem: number) {
      const stamp = [
        star(0, 89, 32, body) + dot(0, 89, 9, paper),
        path('M-29 85H29Q25 108 7 110V115H-7V110Q-25 108-29 85Z', body) +
          line('M-11 78q-7-6 0-14M0 78q-7-6 0-14M11 78q-7-6 0-14', paper, 4),
        path('M0 116Q-39 84-22 72Q-9 64 0 81Q9 64 22 72Q39 84 0 116', body),
      ][emblem]
      return group(
        `translate(${x} ${y}) scale(${size})`,
        line('M0-240V0', ink, 6) +
          rect(-41, -11, 82, 196, ink, 10) +
          rect(-71, 0, 142, 174, ink, 61) +
          rect(-65, 4, 130, 165, body, 55) +
          line(
            repeat(10, (i) => {
              const w = [36, 53, 60, 64, 65, 65, 64, 60, 53, 36][i]
              return `M-${w} ${12 + i * 16.5}q${w} 16 ${2 * w} 0`
            }),
            ink,
            2,
          ) +
          dot(0, 89, 47, paper) +
          dot(0, 89, 39, ink) +
          stamp +
          line('M0 185v29', ink, 7) +
          path('M-4 203H4L10 238L0 231L-10 238Z', body),
      )
    }
    const bulbs = repeat(14, (i) => {
      const x = 36 * i,
        y = 124 + 57 * Math.sin((Math.PI * x) / 480)
      return dot(x, y, 9, ink) + dot(x, y, 6, paper)
    })
    return flip(
      stars(23, 296) +
        skyline(366, mid) +
        rect(0, 360, 480, 110, mid) +
        skyline(441, ink) +
        line('M-10 119Q240 243 490 119', ink, 6) +
        bulbs +
        lantern(458, 152, 0.65, gold, 0) +
        lantern(n(35, 68), 172, 0.86, red, 2) +
        lantern(n(308, 353), 188, 1.08, gold, (variant + 2) % 3) +
        lantern(n(149, 184), 164, 1.38, red, variant),
    )
  }

  function midnight() {
    const x = n(85, 365),
      radius = n(39, 70)
    const carriage =
      rect(0, 0, 198, 84, paper, 8) +
      rect(0, 52, 198, 13, red) +
      rect(4, 67, 190, 10, mid) +
      rect(79, 7, 40, 69, ink) +
      rect(82, 12, 15, 32, gold, 2) +
      rect(101, 12, 15, 32, gold, 2) +
      repeat(4, (i) => rect(8 + i * 35 + (i > 1 ? 49 : 0), 12, 30, 31, ink, 3)) +
      repeat(4, (i) => rect(11 + i * 35 + (i > 1 ? 49 : 0), 15, 24, 25, pick([gold, gold, sky]), 2)) +
      dot(25, 84, 11, ink) +
      dot(173, 84, 11, ink) +
      rect(32, -9, 48, 9, mid)
    return flip(
      stars(46, 275) +
        dot(x, 195, radius, gold) +
        (variant === 1 ? dot(x + 22, 184, radius - 6, sky) : '') +
        skyline(323, mid) +
        rect(0, 316, 480, 126, mid) +
        line('M0 171Q201 227 480 189M0 225H480M94 175V354M89 220H143M426 166V350M376 220H433', ink, 6) +
        group(
          `translate(${-n(7, 132)} 250)`,
          repeat(4, (i) => group(`translate(${i * 204} 0)`, carriage)),
        ) +
        rect(0, 341, 480, 20, ink) +
        rect(0, 350, 480, 3, sky) +
        line('M-30 435L129 356L309 435L477 356M-30 356L129 435L309 356L477 435', ink, 12) +
        skyline(464, ink) +
        (variant === 2
          ? rect(83, 188, 12, 270, ink) +
            rect(66, 161, 46, 99, ink, 20) +
            dot(89, 187, 13, red) +
            dot(89, 227, 13, mid)
          : ''),
    )
  }

  // The text comes only from the built-in station and song dictionaries.
  // Printing a catalogue number distinguishes songs even when a title recurs.
  const scene = [coast, market, midnight, windowSeat, mall, afterburn][channel]()
  const color = channel === 2 ? paper : ink
  const face = pick(
    [
      ['Bric', 'Archivo'],
      ['Archivo', 'Bric'],
      ['Bric', 'Archivo'],
      ['Shrikhand', 'Bric'],
      ['Shrikhand', 'Archivo'],
      ['Archivo', 'Bric'],
    ][channel],
  )
  const title = songInfo(channel, seed).title
  const label = channels[channel].label || channels[channel].name
  const edition = editionOf({ channel, seed })
  const foil = edition
    ? group(
        'translate(375 132) rotate(12 44 44) scale(1.38)',
        dot(32, 32, 31, '#ffdc42') + '<g color="#160f0a">' + seal(channel) + '</g>',
      )
    : ''
  const id = edition
    ? 'NO. ' + String(edition).padStart(4, '0') + '  /  ' + dateOf(edition)
    : 'NR' + (channel + 1) + '–' + seed.toString(36).toUpperCase().padStart(7, '0')
  const type = (x: number, y: number, text: string, align = 'start') =>
    `<text x="${x}" y="${y}" fill="${y < 100 ? color : paper}" text-anchor="${align}" font-family="Bric" font-size="16" font-weight="800" letter-spacing="1.3">${text}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">
    ${rect(0, 0, 480, 480, sky)}${scene}${rect(0, 0, 480, 120, sky)}
    ${type(20, 27, edition ? 'DAILY SPECIAL' : 'NOODLE RADIO') + type(460, 27, id, 'end') + line('M21 37H459', color, 2)}
    <text x="21" y="106" font-family="${face}" fill="${color}" font-weight="${face === 'Bric' ? 800 : 900}"
      font-size="${face === 'Shrikhand' ? 66 : 75}" textLength="438" lengthAdjust="spacingAndGlyphs"
      font-style="${face === 'Archivo' ? 'italic' : 'normal'}">${face === 'Archivo' ? title.toUpperCase() : title}</text>
    ${foil}
    ${rect(0, 440, 480, 40, ink) + type(20, 466, label.toUpperCase()) + type(460, 466, 'STEREO', 'end')}
    ${dot(349, 460, 9, paper) + dot(359, 460, 9, paper) + dot(349, 460, 5, ink) + dot(359, 460, 5, ink)}
  </svg>`
}
