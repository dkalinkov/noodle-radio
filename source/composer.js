// A seed fixes the score, instrumental gestures and track ID, so a replay is exact.
function dice(seed) {
  let state = seed >>> 0
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let z = state
    z = Math.imul(z ^ (z >>> 15), z | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
  const pick = (a) => a[Math.floor(random() * a.length)]
  return { random, pick }
}
const names = [
  [
    'Paper Coral Yuzu Summer Clear Peach Lemon Mango Honey Slow Soda Palm April Ocean Mint Pink Blue Gold Sunday Cherry',
    'Sky Tide Taxi Arcade Beach Drive Soda Pier Letter Radio Rain Hearts Ferry Waves Film Lane Motel Hour Pool Bay',
  ],
  [
    'Chili Vinyl Miso Hot Lucky Spice Silk Late Neon Brass Red Green Tokyo Lime Sweet Ginger Yuzu Tiny Tiger Extra',
    'Club Shift Alley Rush Street Jam Step Steam Line Booth Funk Kick Bounce Shoes Groove Taxi Break Heat Market Walk',
  ],
  [
    'Soft Velvet Blue Quiet Smoke Rain Silver Winter Low Empty Distant Last Warm Pale Autumn Tokyo Half Lunar Slow After',
    'Hours Train Moon Seat Glass Snow River Song Light Mist Room Bridge Coffee Letter Waltz Rain Bell West Hotel Sky',
  ],
  [
    'Window Rain Sunday Paper Study Warm Quiet Sketch Dusty Coffee Blue Sleepy Late Pocket Sidewalk Little',
    'Seat Notes Pages Light Steam Tape Bus Break Beats Steps Keys Tea Ink Chords Porch Radio',
  ],
  [
    'Plaza Pastel Mirror Violet Hazy Palm Marble Glass Soft Coral Sunset Neon Distant Crystal Hotel Ocean',
    'Mall Floor VHS Wave Lobby Dreams Tower Echo Pool Club Beach Drift Air Suite Memory Drive',
  ],
  [
    'Acid Heat Vinyl Power Turbo Club Rubber Metro Chrome Sonic Pulse Fast Electric Rhythm Jet Disco',
    'Cut Hook System Bass Mode Rush Switch Circuit Lane Track Fever Break Bounce Lift Drive Funk',
  ],
]
function identity(channel, seed) {
  const { pick, random } = dice(seed)
  const [min, max] = channels[channel].bpm,
    [a, b] = names[channel]
  const first = pick(a.split(' ')),
    last = pick(b.split(' ').filter((x) => x !== first))
  const key = pick(['C', 'F', 'Bb', 'Eb', 'Ab', 'G', 'D', 'A', 'E', 'Db', 'B', 'Gb'])
  const tempo = min + Math.floor(random() * (max - min + 1))
  const groove = Math.floor(random() * 4)
  const opening = Math.floor(
    random() * (channel < 3 ? charts[channel].verse.length : records[channel - 3].length),
  )
  return { seed, opening, channel, title: first + ' ' + last, key, tempo, groove }
}
// Both the automatic advance and Skip choose the same successor.
// Keep adjacent songs apart in tempo, tonic, title and rhythm section.
function successor(meta) {
  const { random } = dice(meta.seed ^ 0xad7182a3)
  for (;;) {
    const seed = Math.floor(random() * 4294967296)
    const next = identity(meta.channel, seed)
    if (
      next.key !== meta.key &&
      next.title.split(' ').every((part) => !meta.title.split(' ').includes(part)) &&
      next.groove !== meta.groove &&
      Math.abs(meta.tempo - next.tempo) >= 4 &&
      next.opening !== meta.opening
    )
      return seed
  }
}
// Two related four-bar phrases make each section. The numerals specify harmonic
// functions. Tonal resolves them into actual notes in the key of each song.
const charts = [
  {
    // City pop
    verse: [
      'IVmaj9 V13 IIIm7 VIm9',
      'Imaj9 IIIm7 IVmaj9 III7b9',
      'VIm9 IIIm7 IVmaj9 Imaj9',
      'Imaj9 VI7b9 IIm9 V13',
      'IVmaj9 IIIm7 IIm9 Imaj9',
      'IIm9 V13 Imaj9 VI7b9',
    ],
    reply: [
      'IIm9 V13 Imaj9 I13',
      'IVmaj9 IVm6 IIIm7 VI7b9',
      'IIm9 IIIm7 IVmaj9 V13',
      'VIm9 II9 IIm9 V13',
      'IIIm7 VI7b9 IIm9 V9',
    ],
    hook: [
      'Imaj9 VIm9 IVmaj9 V13',
      'IVmaj9 V13 IIIm7 VI7b9',
      'Imaj9 I13 IVmaj9 IVm6',
      'VIm9 IVmaj9 V13 Imaj9',
    ],
    lift: [
      'IIIm7 III7b9 VIm9 Vm9',
      'IVmaj9 IVm9 bVII13 Imaj9',
      'bVImaj7 bVII13 Imaj9 I13',
      'VIm9 II13 IIm9 V13',
    ],
    tag: ['IVmaj9 V13 Imaj9', 'IIm9 V13 Imaj9', 'IVmaj9 IVm6 Imaj9', 'IIm9 bVII13 I6'],
  },
  {
    // Minor funk and Dorian vamps
    verse: [
      'Im9 IV13 Im9 IV9',
      'Im9 Im9 bVII9 IV9',
      'Im9 bIIImaj7 IV9 bVII13',
      'Im9 bVII13 IV9 Im9',
      'IV9 Im9 IV13 Im9',
      'Im9 IV9 bVII13 bIIImaj9',
    ],
    reply: [
      'bVImaj9 bVII13 Im9 V7b9',
      'IV9 IV9 Im9 V7b9',
      'IV9 bIIImaj9 IIm7b5 V7b9',
      'Im9 bVII13 bVImaj9 V7b9',
      'bIIImaj7 IV9 bVII9 V7b9',
    ],
    hook: ['bIIImaj9 IV13 Im9 Im9', 'IV13 bVII13 Im9 Im9', 'Im9 IV9 Im9 bIIImaj9', 'bVImaj7 bVII13 Im9 IV9'],
    lift: [
      'bVImaj9 Vm9 IVm9 bVII13',
      'IVm9 bVII13 bIIImaj9 V7b9',
      'bIIImaj7 bVImaj9 IIm7b5 V7b9',
      'IV9 IV9 bIIImaj7 Im9',
    ],
    tag: ['IIm7b5 V7b9 Im9', 'bVImaj9 bVII9 Im9', 'IV9 V7b9 Im9', 'bIIImaj7 IV9 Im9'],
  },
  {
    // Piano trio
    verse: [
      'Imaj9 VI7b9 IIm9 V13',
      'IIm9 V13 Imaj9 VI7b9',
      'IVmaj9 IVm6 IIIm7 VI7b9',
      'Imaj9 I13 IVmaj9 IVm6',
      'IIIm7 VI7b9 IIm9 V13',
      'Imaj9 #IVm7b5 IVmaj9 IIIm7',
    ],
    reply: [
      'IIIm7 VI7b9 IIm9 V7b9',
      'IIm9 V13 Imaj9 VI7b9',
      'IIm9 bVII13 Imaj9 I13',
      'VIm9 II9 IIm9 V13',
      'IVmaj9 IVm6 Imaj9 V13',
    ],
    hook: ['IVmaj9 IVm6 IIIm7 VI7b9', 'Imaj9 VIm9 IIm9 V13', 'IIIm7 III7b9 VIm9 II9', 'IIm9 V13 IIIm7 VI7b9'],
    lift: [
      'Vm9 I13 IVmaj9 IVmaj9',
      'IVm9 bVII13 Imaj9 VI7b9',
      'VIm9 II13 IIm9 V13',
      'III7b9 VI7b9 II9 V13',
      'bIIImaj9 bVImaj9 IIm9 V7b9',
    ],
    tag: ['IIm9 V7b9 Imaj9', 'IIm9 V13 I6', 'IVm9 bVII13 Imaj9', 'IIm9 bII13 Imaj9'],
  },
]
function harmonicPlan(channel, meta, pick) {
  const set = charts[channel]
  const start = set.verse[meta.opening]
  const hook = pick(set.hook.filter((x) => x !== start))
  const a = pick(set.reply),
    b = pick(set.reply.filter((x) => x !== a))
  const bridge = pick(set.lift),
    tag = pick(set.tag)
  const resolve = tag.split(' ').at(-1)
  return {
    intro: start,
    verse: start + ' ' + a,
    chorus: hook + ' ' + b,
    bridge: bridge + ' ' + pick(set.reply.filter((x) => x !== b)),
    solo: pick(set.verse.filter((x) => x !== start)) + ' ' + b,
    outro: resolve + ' ' + tag,
  }
}
function formFor(tempo, pick) {
  // The two four-bar bookends account for one eight-bar block. Leave room for
  // rubato and the crossfade when choosing a duration.
  const counts = Array.from({ length: 15 }, (_, i) => i + 6).filter((n) => {
    const seconds = ((n + 1) * 8 * 240) / tempo
    return seconds > 185 && seconds < 297
  })
  const length = pick(counts)
  const form = pick([
    ['verse', 'chorus', 'verse'],
    ['verse', 'verse', 'chorus'],
    ['chorus', 'verse', 'chorus'],
  ]).slice()
  const pairs = [
    ['bridge', 'solo'],
    ['chorus', 'bridge'],
    ['solo', 'verse'],
    ['verse', 'chorus'],
    ['solo', 'bridge'],
  ]
  while (form.length < length - 3) {
    const recent = form.slice(-3)
    const fresh = pairs.filter(([x, y]) => x !== recent.at(-1) && !(recent.includes(x) && recent.includes(y)))
    const pair = pick(fresh.length ? fresh : pairs.filter(([x]) => x !== form.at(-1)))
    form.push(...pair.slice(0, length - 3 - form.length))
  }
  const contrast = ['bridge', 'solo'].filter((x) => !form.slice(-2).includes(x))
  form.push(contrast[0] || 'verse', 'quiet', 'chorus')
  return ['intro', ...form, 'outro']
}
function harmony(key, numerals) {
  const { Progression, Voicing, Chord, Note } = Tonal
  const symbols = Progression.fromRomanNumerals(key, numerals.split(' '))
  const chords = Voicing.sequence(symbols, {
    voices: 4,
    bass: 'external',
    extensions: 'available',
    range: ['C3', 'G4'],
  })
  return symbols.map((symbol, i) => {
    const info = Chord.get(symbol),
      rootClass = Note.chroma(info.tonic)
    const root = 28 + ((rootClass - 4 + 12) % 12)
    const tones = info.notes.map((n) => Note.chroma(n))
    const shape =
      chords[i]?.length === 4 ? chords[i] : Voicing.get(symbol, { voices: 4, range: ['B2', 'A4'] })
    if (info.empty || !shape.length) throw Error('Missing harmony for ' + symbol)
    const chord = shape.map((n) => Note.midi(n))
    const relative = (d) => tones.includes((rootClass + d) % 12)
    const third = relative(3) ? 3 : 4,
      fifth = relative(6) && !relative(7) ? 6 : 7
    return { symbol, root, third, fifth, chord, tones, home: rootClass }
  })
}
// Motifs carry their own syncopation and pitch contour. Reuse a question in bars
// 1 and 3, then bring it back with a different answer in the second half.
const attacks = [
  [
    [0, 3, 6, 10, 14],
    [2, 5, 7, 12],
    [0, 2, 6, 9, 12],
    [3, 6, 8, 11],
    [0, 6, 8, 10, 14],
    [2, 4, 7, 10],
    [0, 4, 6, 8, 13],
  ],
  [
    [0, 3, 6, 7, 11, 14],
    [2, 5, 6, 10, 13],
    [0, 3, 7, 11],
    [0, 1, 3, 6, 10],
    [1, 4, 7, 10, 14],
    [0, 3, 5, 7, 11],
    [2, 6, 7, 10, 12],
  ],
  [
    [0, 6, 10],
    [2, 4, 8, 12],
    [0, 4, 6, 10],
    [2, 6, 8],
    [0, 6, 8, 10, 14],
    [4, 8, 10, 12],
    [0, 2, 6, 12],
  ],
]
function motif(channel, pick, random) {
  const { RhythmPattern, Pattern } = Tonal
  const grid = channel === 2 ? 8 : 16
  const phrase = () => {
    const pulse = RhythmPattern.euclid(grid, pick(channel === 2 ? [3, 4] : [4, 5, 5]))
    const offsets = RhythmPattern.toOnsets(RhythmPattern.rotate(pulse, pick([0, 1, 2]))).map(
      (s) => (s * 16) / grid,
    )
    const times = random() < 0.32 ? offsets : pick(attacks[channel]).slice()
    const anchor = pick([0, 1, -1, 2, -2])
    const path = pick([
      [0, 2, 4, 3, 2, 1],
      [0, 0, 2, 4, 1, 0],
      [0, -2, -1, 0, 2, 1],
      [0, 1, 2, 4, 3, 1],
      [0, 3, 2, 0, -1, -2],
      [0, -1, -3, -1, 0, 2],
      [0, 2, 1, 2, 4, 3],
      [0, -1, 1, 2, 1, 3],
    ])
    return { times, offsets: path.map((n) => n + anchor) }
  }
  const call = phrase(),
    answer = phrase(),
    middle = phrase()
  const pattern = Pattern.arpeggio(pick(['up-down', 'down-up', 'thumb-up', 'converge', 'diverge']), 4)
  return { call, answer, middle, pattern, register: pick([68, 69, 71, 72, 73]), direction: pick([-1, 1]) }
}
function melodyFor(channel, harmonies, idea, pick, random, solo = false) {
  const center = idea.register,
    low = 60,
    high = channel === 1 ? 80 : 81
  let previous = center
  return harmonies.map((h, bar) => {
    const reply = bar % 2 === 1,
      rest = bar % 4 === 3
    const phrase = bar === 4 || bar === 5 ? idea.middle : reply ? idea.answer : idea.call
    let hits = phrase.times.slice()
    if (reply && hits.length > 3) hits.pop()
    if (rest) hits = hits.filter((s) => s < 10).slice(0, channel === 1 ? 3 : 2)
    if (solo && !rest && hits.at(-1) < 12) hits.push(12, 14)
    const line = []
    const color = h.tones.filter((n) => n !== (h.home + 1) % 12)
    const upper = [...new Set([...color, ...h.chord.map((n) => n % 12)])]
    const mode = h.third === 3 ? 'minor pentatonic' : 'major pentatonic'
    const local = Tonal.Scale.get(Tonal.Chord.get(h.symbol).tonic + ' ' + mode).notes.map((n) =>
      Tonal.Note.chroma(n),
    )
    for (let i = 0; i < hits.length; i++) {
      const tick = hits[i],
        gap = (hits[i + 1] ?? 16) - tick,
        last = i === hits.length - 1
      const short = gap <= 2 && !last
      // The contour is independent of the key. Land long, accented notes on
      // stable chord tones, using short pentatonic neighbours in between.
      const pool = short && i > 0 && tick % 4 ? [...upper, ...local] : color
      const turn = bar === 2 ? idea.direction * 2 : bar === 6 ? -idea.direction * 2 : 0
      let target = center + turn + phrase.offsets[i % phrase.offsets.length] * 1.8
      if (reply) target -= 2
      if (rest && last) target = center - 3
      if (solo) target = h.chord[idea.pattern[i % idea.pattern.length]] + 12
      let best = Infinity,
        note = previous
      for (let p = low; p <= high; p++) {
        if (!pool.includes(p % 12)) continue
        const leap = Math.abs(p - previous)
        const cost =
          Math.abs(target - p) +
          Math.max(leap - 5, 0) * 2 +
          leap * 0.23 +
          (leap === 0 && (i > 0 || rest) ? 2.7 : 0) +
          (last && rest && p % 12 === h.home ? -0.9 : 0) +
          random() * 0.84
        if (cost < best) {
          best = cost
          note = p
        }
      }
      const hold =
        channel === 1 ? pick([1.25, 1.65, 2.4]) : channel === 2 ? pick([3.5, 4.5, 6]) : pick([2, 2.9, 3.8])
      const gate = Math.min(gap, last ? (rest ? 6 : channel === 1 ? 2.75 : 4.7) : short ? gap : hold)
      line.push([tick, note, gate])
      previous = note
    }
    return line
  })
}
function sketch(channel, seed) {
  const meta = identity(channel, seed)
  if (channel >= 3) return makeSide(meta)
  const { pick, random } = dice(seed ^ 0xf97aedb1)
  const { tempo, key, groove } = meta
  const jazz = channel === 2,
    funk = channel === 1
  const form = formFor(tempo, pick)
  const map = harmonicPlan(channel, meta, pick)
  const head = motif(channel, pick, random)
  const books = {}
  for (const [section, symbols] of Object.entries(map)) {
    const changes = harmony(key, symbols)
    const idea =
      section === 'intro' || section === 'verse' || section === 'outro' ? head : motif(channel, pick, random)
    const phrase = melodyFor(channel, changes, idea, pick, random, section === 'solo')
    books[section] = changes.map((chord, i) => ({ ...chord, phrase: phrase[i] }))
  }
  const leads = jazz
    ? ['piano', 'piano', 'tenor', 'piano']
    : funk
      ? ['tenor', 'guitar', 'piano', 'tenor']
      : ['piano', 'guitar', 'piano', 'tenor']
  const front = jazz
    ? 'piano'
    : funk
      ? pick(['tenor', 'tenor', 'guitar'])
      : pick(['piano', 'guitar', 'piano'])
  const second = jazz && groove % 2 === 0 ? 'piano' : pick(leads.filter((x) => x !== front))
  const visits = {},
    bars = []
  for (const [sectionIndex, name] of form.entries()) {
    const repeat = visits[name] || 0
    visits[name] = repeat + 1
    const refrain = name === 'chorus',
      intro = name === 'intro',
      ending = name === 'outro'
    const solo = name === 'solo',
      bridge = name === 'bridge',
      quiet = name === 'quiet'
    const book = books[quiet ? 'verse' : name]
    const voice = quiet
      ? 'piano'
      : solo
        ? jazz
          ? pick(leads)
          : pick(leads.filter((x) => x !== front))
        : bridge
          ? second
          : refrain
            ? front
            : repeat % 2 === 1
              ? second
              : front
    const improvised =
      solo && repeat ? melodyFor(channel, book, motif(channel, pick, random), pick, random, true) : null
    for (let i = 0; i < book.length; i++) {
      const final = ending && i === book.length - 1
      const response = !jazz && i % 4 === 3 && !quiet && !ending
      const lead = response ? (voice === front ? second : front) : voice
      let phrase = (improvised?.[i] || book[i].phrase).slice()
      if (intro && i < 2) phrase = phrase.slice(0, groove % 2 === 0 ? 2 : 3)
      if (quiet || ending) phrase = phrase.slice(0, 2)
      if (repeat && !solo && !refrain && i % 4 === 1) phrase = phrase.slice(1)
      if (repeat && i % 2 && i !== 7 && phrase.length > 2 && random() < 0.45) phrase.pop()
      if (final) phrase = []
      const down = (quiet && i < 5) || (intro && i < 2) || (ending && i >= 1)
      const strength = quiet ? 0.86 : intro ? 0.93 : refrain ? 1.04 : ending ? 0.89 : 1
      const rubato =
        1 +
        (random() - 0.5) * 0.009 +
        (jazz ? 0.011 : 0.004) * Math.sin((i * Math.PI) / 4) +
        (i === 7 ? (jazz ? 0.021 : 0.008) : 0) +
        (ending ? 0.016 * i : 0)
      bars.push({
        ...book[i],
        phrase,
        lead,
        name,
        sectionIndex,
        index: i,
        repeat,
        final,
        down,
        solo,
        bridge,
        refrain,
        strength,
        frames: Math.round(((SR * 240) / tempo) * rubato),
      })
    }
  }
  const fade = Math.round(SR * Math.min(1.95, 150 / tempo))
  meta.duration = (bars.reduce((sum, b) => sum + b.frames, 0) - fade) / SR
  const feel = (jazz ? [0.76, 1.12, 0.93, 1.24] : [0.67, 1.16, 0.94, 1.36])[groove]
  return { meta, bars, form, feel, fade, front }
}
