import type { Harmony } from '../score.js'
import * as Tonal from 'tonal'

export function harmony(key: string, numerals: string): Harmony[] {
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
      rootClass = Note.chroma(info.tonic!)!
    const root = 28 + ((rootClass - 4 + 12) % 12)
    const tones = info.notes.map((n) => Note.chroma(n)!)
    const shape =
      chords[i]?.length === 4 ? chords[i] : Voicing.get(symbol, { voices: 4, range: ['B2', 'A4'] })
    if (info.empty || !shape.length) throw Error('Missing harmony for ' + symbol)
    const chord = shape.map((n) => Note.midi(n)!)
    const relative = (d: number) => tones.includes((rootClass + d) % 12)
    const third = relative(3) ? 3 : 4,
      fifth = relative(6) && !relative(7) ? 6 : 7
    return { symbol, root, third, fifth, chord, tones, home: rootClass }
  })
}
