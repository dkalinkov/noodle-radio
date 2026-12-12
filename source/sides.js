// Four-bar themes written against the changes in C. Timing in sixteenths,
// MIDI pitch and length. Gaps are part of the phrase.
const records = [
  [
    // Lo-fi
    [
      'IVmaj9 IIIm7 IIm9 V13',
      '2 72 3, 5 76 1, 7 79 5, 17 76 3, 21 74 1, 23 71 4, 38 69 2, 41 72 4, 50 71 1, 52 69 2, 55 67 5',
    ],
    ['Imaj9 VI7b9 IIm9 V13', '3 67 2, 6 71 2, 10 74 6, 19 73 4, 34 72 3, 38 69 2, 43 65 3, 54 62 2, 57 67 4'],
    [
      'VIm9 IIIm7 IVmaj9 IVm6',
      '0 76 4, 6 74 1, 7 72 3, 12 71 2, 19 67 6, 32 69 4, 38 72 1, 39 76 4, 51 74 2, 54 72 4',
    ],
    [
      'IIm9 V13 Imaj9 Imaj9',
      '6 65 2, 9 69 4, 14 72 2, 16 71 3, 22 67 2, 32 64 6, 40 62 2, 43 60 4, 55 67 1, 58 71 2',
    ],
    [
      'IVmaj9 IVm6 IIIm7 VI7b9',
      '0 69 3, 5 72 1, 7 76 6, 19 74 2, 22 72 5, 35 71 4, 41 67 2, 47 64 1, 49 67 3, 54 70 3',
    ],
    [
      'Im9 IV9 bVImaj9 V7b9',
      '3 70 2, 6 67 3, 10 63 4, 19 65 2, 22 69 3, 27 72 3, 36 70 3, 41 67 3, 52 65 1, 54 62 4',
    ],
    [
      'Im9 bVIImaj7 bVImaj9 bVII13',
      '2 62 1, 4 63 3, 8 67 5, 20 65 2, 24 62 4, 34 63 2, 38 67 5, 48 65 3, 54 62 2, 58 60 2',
    ],
    [
      'Imaj9 IIIm7 VIm9 IIm9',
      '1 76 4, 6 74 2, 10 71 4, 22 67 3, 27 64 3, 35 67 1, 37 69 6, 51 65 3, 54 64 1, 56 62 6',
    ],
  ],
  [
    // Vaporwave
    ['IVmaj9 V13 IIIm7 VIm9', '2 69 6, 10 72 4, 16 71 8, 26 67 3, 36 71 3, 40 74 6, 49 72 10'],
    ['Imaj9 IIIm7 IVmaj9 IVm6', '0 71 7, 9 74 3, 14 76 2, 16 79 9, 35 76 4, 42 72 3, 50 68 5, 56 65 5'],
    ['Im9 IV13 Im9 bVII13', '4 67 5, 10 70 4, 18 69 6, 26 65 4, 36 63 3, 40 67 7, 52 65 7'],
    ['VIm9 IVmaj9 Imaj9 V13', '1 72 5, 7 71 2, 10 69 4, 16 64 9, 36 67 4, 42 71 3, 50 74 6, 58 76 3'],
    ['bVImaj9 bVII13 Im9 Im9', '6 67 4, 11 70 3, 17 72 6, 24 74 4, 32 75 7, 41 74 3, 48 70 9'],
    ['IIm9 IIIm7 IVmaj9 V13', '2 65 4, 8 69 5, 18 67 3, 22 71 6, 34 69 3, 40 72 6, 49 71 8'],
    ['IVmaj9 IIIm7 IIm9 V13', '4 76 7, 13 72 2, 19 71 9, 35 69 5, 42 65 4, 48 67 8, 58 62 4'],
    ['Imaj9 I13 IVmaj9 bVII13', '0 67 5, 6 71 2, 10 74 6, 19 70 5, 33 69 7, 44 72 3, 50 70 4, 56 65 6'],
  ],
  [
    // Techno funk
    [
      'Im9 Im9 IV13 IV13',
      '2 67 1, 5 70 1, 7 72 2, 11 70 1, 14 67 1, 19 63 1, 22 60 2, 34 65 1, 37 69 1, 39 72 2, 43 69 1, 50 67 1, 54 63 2',
    ],
    [
      'Im9 bIIImaj7 IV9 bVII9',
      '0 60 1, 3 63 2, 7 67 1, 10 70 2, 18 67 2, 23 63 1, 26 62 2, 32 65 1, 35 69 2, 39 72 1, 43 69 1, 51 65 1, 55 62 3',
    ],
    [
      'Im9 IV9 bVII13 Im9',
      '1 67 1, 3 67 1, 6 63 2, 11 60 2, 21 65 1, 23 69 1, 26 72 2, 34 70 2, 39 65 2, 43 62 1, 50 63 1, 54 60 3',
    ],
    [
      'Im9 Im9 bVImaj9 V7b9',
      '2 72 1, 6 67 2, 10 63 1, 13 67 1, 18 72 1, 22 67 2, 26 63 1, 34 68 1, 38 67 2, 43 63 2, 50 62 1, 53 65 1, 56 67 2',
    ],
    [
      'IV13 IV13 Im9 Im9',
      '3 65 1, 6 69 1, 7 72 2, 11 69 1, 14 65 1, 22 63 2, 27 60 1, 35 63 1, 38 67 1, 39 70 2, 43 67 1, 50 63 1, 55 60 3',
    ],
    [
      'Im9 bVII9 Im9 IV9',
      '0 67 1, 3 63 1, 6 67 1, 10 72 2, 19 70 2, 25 65 2, 32 67 1, 35 63 1, 38 67 1, 42 72 2, 49 69 1, 55 65 2',
    ],
    [
      'Im9 IV13 Im9 bIIImaj7',
      '2 63 1, 4 67 1, 7 70 1, 9 72 2, 14 67 1, 17 69 1, 20 65 1, 23 63 2, 34 63 1, 36 67 1, 39 70 1, 41 72 2, 51 70 1, 54 67 2',
    ],
    [
      'Im9 Im9 IV9 V7b9',
      '2 60 2, 6 63 1, 9 67 2, 14 70 1, 19 72 2, 26 67 2, 34 65 2, 38 69 1, 41 72 2, 46 69 1, 50 67 2, 55 65 1, 57 62 2',
    ],
  ],
]
const performers = [
  [1049, 1103, 851, 574],
  [4, 877, 3, 6],
  [13, 490, 1080, 40],
]
function makeSide(meta) {
  const { random, pick } = dice(meta.seed ^ 0xb2ea84)
  const { channel, tempo, key, opening, groove } = meta
  const side = channel - 3,
    fast = side === 2,
    slow = side === 1,
    crate = records[side]
  // A & B must belong to the same mode so the sampled phrases sit together.
  const minor = (x) => /^(Im9|bVImaj9)/.test(x[0])
  const A = crate[opening],
    B = pick(crate.filter((x) => x !== A && (fast || minor(x) === minor(A))))
  const transpose = ((Tonal.Note.chroma(key) + 5) % 12) - 5
  function band([chart, line]) {
    const notes = line.split(',').map((s) => s.trim().split(' ').map(Number))
    return harmony(key, chart).map((changes, i) => ({
      ...changes,
      phrase: notes
        .filter(([s]) => Math.floor(s / 16) === i)
        .map(([s, n, len]) => [s % 16, n + transpose, len]),
    }))
  }
  const tape = themes(meta, [band(A), band(B)])
  const groups = Array.from({ length: 18 }, (_, i) => i + 6).filter(
    (n) => (n * 1920) / tempo > 185 && (n * 1920) / tempo < 298,
  )
  const count = pick(groups)
  const form = ['intro', 'verse', 'hook']
  const sections = fast
    ? ['groove', 'build', 'drop', 'verse', 'hook', 'break', 'groove', 'drop']
    : ['verse', 'bridge', 'hook', 'break', 'verse', 'hook', 'bridge', 'groove']
  let at = pick(fast ? [0, 1, 3, 5] : [0, 1, 3, 6])
  while (form.length < count - 3) {
    const next = sections[at++ % sections.length]
    if (next !== form.at(-1)) form.push(next)
  }
  if (fast && form.at(-1) === 'build') form[form.length - 1] = 'groove'
  if (!fast && form.at(-1) === 'break') form[form.length - 1] = 'bridge'
  form.push(fast ? 'build' : 'break', fast ? 'drop' : 'hook', 'outro')
  const main = slow ? 'pianet' : fast ? 'wurli' : pick(['pianet', 'wurli', 'piano'])
  const leadChoice = fast
    ? pick(['guitar', 'wurli', 'clav'])
    : slow
      ? pick(['tenor', 'pianet', 'guitar'])
      : pick(['guitar', 'piano', 'wurli'])
  const lead = !fast && (leadChoice === main || (!slow && meta.seed % 4 === 0)) ? 'vibes' : leadChoice
  const bars = []
  let frames = 0
  for (const [section, name] of form.entries()) {
    for (let i = 0; i < 8; i++) {
      const j = bars.length,
        final = j === count * 8 - 1
      const slice =
        name === 'bridge' ||
        name === 'break' ||
        name === 'build' ||
        (name === 'hook' && i >= 4) ||
        (name === 'outro' && i < 4)
          ? 1
          : 0
      const variation =
        (name === 'bridge' && i >= 4) || (name === 'build' && section > 4)
          ? 2
          : (name === 'verse' && section > 1 && i >= 4) ||
              (name === 'drop' && i >= 4) ||
              (name === 'groove' && i >= 4)
            ? 3
            : slice
      const track = tape[variation][final ? 0 : i % 4]
      const response = i >= 4 && (name === 'verse' || name === 'groove' || name === 'drop')
      // Strip the lead line away in the break. The verse answers its first
      // four bars with a shorter version, leaving room for the rhythm section.
      const sparse =
        (name === 'intro' && i < 2) ||
        (name === 'groove' && i < 4) ||
        name === 'break' ||
        (name === 'outro' && i >= 4)
      const quote = track.phrase.filter(([s, n, len], k) => {
        if (final) return false
        if (sparse) return (i === 0 || i === 4) && k < 2
        if (response && i === 7) return k === 0 || s < 7
        if (response && name === 'verse') return k === 0 || len > (fast ? 1 : 3)
        if (name === 'build') return i >= 4 && s < 9
        return true
      })
      const end = Math.round(((j + 1) * SR * 240) / tempo)
      const solo = name === 'bridge' || (name === 'verse' && section > 1 && i >= 4)
      const front = solo ? (fast ? 'guitar' : lead === 'vibes' ? 'piano' : 'vibes') : lead
      bars.push({
        ...track,
        lead: front,
        phrase: quote,
        frames: end - frames,
        name,
        index: i,
        section,
        final,
      })
      frames = end
    }
  }
  const fade = Math.round(SR * (fast ? 120 / tempo : Math.min(2.2, 150 / tempo)))
  meta.duration = (frames - fade) / SR
  const drums = drumming[performers[side][groove]]
  return {
    meta,
    bars,
    form,
    fade,
    side,
    main,
    lead,
    drums,
    offset: pick([0, 4, 8]),
    swing: random(),
    hue: random(),
  }
}
