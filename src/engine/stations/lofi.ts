import type { Harmony, Palette, ProducedBar, ProducedScore, Role, Voice } from '../score.js'
import type { Identity } from '../../shared/music.js'
import type { PickOne } from '../../shared/song.js'
import forms from '../../../assets/models/forms.json'
import drumming from '../../../assets/models/drumming.json'
import { dice, overlapFrames, songGroups } from '../../shared/song.js'
import { SR } from '../../shared/stations.js'
import { harmony } from '../composition/harmony.js'
import { isMelodicRole, writeLofi, type LofiPlan, type LofiUnit } from '../composition/lines.js'
import { extraLoop, loops } from './changes.js'

const performers = [1049, 1103, 851, 574]
const keysPool: readonly (readonly [Voice, number])[] = [
  ['parlor', 1],
  ['pianet', 1],
  ['archtop', 0.75],
  ['nylon', 0.55],
]
const leadPool: readonly (readonly [Voice, number])[] = [
  ['archtop', 1],
  ['parlor', 1],
  ['vibes', 1],
  ['wurli', 1],
  ['guitar', 0.85],
  ['tenor', 0.65],
  ['nylon', 0.75],
  ['harmon', 0.5],
]
const secondPool: readonly (readonly [Voice, number])[] = [
  ['archtop', 0.85],
  ['parlor', 1],
  ['vibes', 1],
  ['wurli', 1],
  ['guitar', 0.8],
  ['tenor', 0.65],
  ['nylon', 0.75],
  ['harmon', 0.6],
  ['harp', 0.65],
]
const compPool: readonly (readonly [Voice, number])[] = [
  ['parlor', 1],
  ['pianet', 1],
  ['wurli', 0.9],
  ['archtop', 0.85],
  ['guitar', 0.75],
  ['nylon', 0.75],
  ['harp', 0.38],
]
const guitars = new Set<Voice>(['archtop', 'guitar', 'nylon'])
const horns = new Set<Voice>(['tenor', 'harmon'])
function clashes(a: Voice, b: Voice): boolean {
  if (a === b) return true
  if (guitars.has(a) && guitars.has(b)) return true
  if (horns.has(a) && horns.has(b)) return true
  return (a === 'pianet' && b === 'wurli') || (a === 'wurli' && b === 'pianet')
}

function pickWeighted<T>(entries: readonly (readonly [T, number])[], random: () => number): T {
  let total = 0
  for (const [, w] of entries) total += w
  let r = random() * total
  for (const [item, w] of entries) {
    r -= w
    if (r < 0) return item
  }
  return entries.at(-1)![0]
}

const blueprintsByLength = new Map<number, string[]>()
for (const bp of forms.blueprints) {
  const len = bp.split('|')[0].length / 4
  let bucket = blueprintsByLength.get(len)
  if (!bucket) {
    bucket = []
    blueprintsByLength.set(len, bucket)
  }
  bucket.push(bp)
}

function parseBlueprint(raw: string): { plan: LofiPlan; form: string[] } {
  const [body, hookChar] = raw.split('|')
  const hookRole = hookChar as Role
  const entries: { role: Role; voices: number; density: number; loud: number }[] = []
  for (let i = 0; i < body.length; i += 4) {
    entries.push({
      role: body[i] as Role,
      voices: Number(body[i + 1]),
      density: Number(body[i + 2]),
      loud: Number(body[i + 3]),
    })
  }
  // Keep intros to one 4-bar unit so the first theme enters promptly. The
  // units that come off repeat the last hook, the way a song plays its final
  // chorus twice, so the bar count is unchanged and the ending stays short.
  let intro = 0
  while (intro < entries.length && entries[intro].role === 'i') intro++
  if (intro > 1 && intro < entries.length && isMelodicRole(entries[intro].role)) {
    const extra = entries.splice(1, intro - 1).length
    let last = entries.length - 1
    while (last > 1 && entries[last].role !== hookRole) last--
    const repeat = entries[last]
    entries.splice(last + 1, 0, ...Array.from({ length: extra }, () => ({ ...repeat })))
  }
  const verseRole = entries.find((e) => isMelodicRole(e.role) && e.role !== hookRole)?.role

  const runs: { role: Role; start: number; end: number }[] = []
  for (let i = 0; i < entries.length;) {
    const role = entries[i].role
    let j = i + 1
    while (j < entries.length && entries[j].role === role) j++
    runs.push({ role, start: i, end: j })
    i = j
  }

  const totalByRole = new Map<Role, number>()
  for (const r of runs) totalByRole.set(r.role, (totalByRole.get(r.role) ?? 0) + 1)

  const seenByRole = new Map<Role, number>()
  const form: string[] = []
  const units: LofiUnit[] = []

  for (const [section, run] of runs.entries()) {
    const { role, start, end } = run
    const occurrence = seenByRole.get(role) ?? 0
    seenByRole.set(role, occurrence + 1)
    const lastOccurrence = occurrence === totalByRole.get(role)! - 1
    const runLength = end - start
    const name =
      role === 'i'
        ? 'intro'
        : role === 'o'
          ? 'outro'
          : role === 'x'
            ? 'break'
            : role === hookRole
              ? 'hook'
              : role === verseRole
                ? 'verse'
                : 'bridge'
    form.push(name)
    for (let u = start; u < end; u++) {
      const e = entries[u]
      units.push({
        role,
        hook: role === hookRole,
        voices: e.voices,
        density: e.density,
        loud: e.loud,
        run: u - start,
        runLength,
        occurrence,
        lastOccurrence,
        section,
        name,
      })
    }
  }

  return { plan: { units, hookRole, verseRole }, form }
}

function chooseBlueprint(unitCount: number, seed: number) {
  const { pick } = dice(seed ^ 0x3b71e9a5)
  return parseBlueprint(pick(blueprintsByLength.get(unitCount)!))
}

// A stream of its own, so the synth's tone leaves the other palette draws alone.
function chooseSynthTone(seed: number): 0 | 1 | 2 {
  const x = dice(seed ^ 0x5d1e7a93).random()
  return x < 0.4 ? 0 : x < 0.72 ? 1 : 2
}

// A stream of its own, so letting the synth sit out leaves the other palette draws alone.
function chooseSynth(seed: number): boolean {
  return dice(seed ^ 0x29c4e71b).random() >= 0.175
}

function choosePalette(seed: number, swing: number): Palette {
  const { random } = dice(seed ^ 0x61a9c4d3)
  const keys: Voice = pickWeighted(keysPool, random)
  const compatibleLeads = leadPool.filter(([v]) => !clashes(keys, v))
  const lead: Voice = pickWeighted(compatibleLeads, random)
  const bass: 'upright' | 'bass' = swing < 0.49 ? 'upright' : 'bass'

  const u = random()
  const optionalCount = u < 0.15 ? 0 : u < 0.55 ? 1 : u < 0.9 ? 2 : 3
  const slots = ['second', 'pad', 'comp'] as const
  const order = [...slots]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const active = new Set(order.slice(0, optionalCount))
  const synth = chooseSynth(seed)

  const palette: Palette = {
    keys,
    lead,
    bass,
    // Songs without the synth keep the pad on so intros, outros and quiet
    // interludes still rest on a sustained bed.
    pad: active.has('pad') || !synth,
    synth,
    synthTone: chooseSynthTone(seed),
  }
  if (active.has('second')) {
    palette.second = pickWeighted(
      secondPool.filter(([v]) => !clashes(v, lead) && !clashes(v, keys)),
      random,
    )
  }
  if (active.has('comp')) {
    palette.comp = pickWeighted(
      compPool.filter(
        ([v]) => !clashes(v, keys) && !clashes(v, lead) && (!palette.second || !clashes(v, palette.second)),
      ),
      random,
    )
  }
  return palette
}

export function makeLofi(meta: Identity, random: () => number, pick: PickOne): ProducedScore {
  const { channel, tempo, key, groove } = meta
  // The broadcast estimates a song's length from this stream: spend the one
  // draw it expects before songGroups(channel, tempo, pick).
  random()
  const count = songGroups(channel, tempo, pick)
  const offset = pick([0, 4, 8])
  const swing = random()
  const hue = random()

  const { charts, minor } = loops(meta, dice(meta.seed ^ 0x7c3d91e).pick)
  const { plan, form } = chooseBlueprint(count * 2, meta.seed)
  const palette = choosePalette(meta.seed, swing)

  const usedCharts = new Set(charts)
  const extraRng = dice(meta.seed ^ 0x4e82b5c1)
  const roleHarmony: Partial<Record<Role, Harmony[]>> = {}
  const firstHarmony = harmony(key, charts[0])
  const secondHarmony = harmony(key, charts[1])
  if (plan.verseRole) roleHarmony[plan.verseRole] = firstHarmony
  roleHarmony[plan.hookRole] = secondHarmony

  for (const u of plan.units) {
    if (!isMelodicRole(u.role) || roleHarmony[u.role]) continue
    const chart = extraLoop(minor, usedCharts, extraRng.pick)
    usedCharts.add(chart)
    roleHarmony[u.role] = harmony(key, chart)
  }

  const unitThemes = writeLofi(meta, plan, palette, roleHarmony, minor)

  const bars: ProducedBar[] = []
  let frames = 0
  const totalBars = count * 8
  for (let uIdx = 0; uIdx < plan.units.length; uIdx++) {
    const u = plan.units[uIdx]
    const themeBars = unitThemes[uIdx]
    const barLead: Voice = u.voices === 2 ? (palette.second ?? palette.keys) : palette.lead
    const counter = u.voices === 3 && palette.second !== undefined
    for (let b = 0; b < 4; b++) {
      const j = bars.length
      const final = j === totalBars - 1
      const track = themeBars[b]
      const end = Math.round(((j + 1) * SR * 240) / tempo)
      bars.push({
        ...track,
        lead: barLead,
        phrase: final ? [] : track.phrase,
        frames: end - frames,
        name: u.name,
        index: (u.run * 4 + b) % 8,
        section: u.section,
        final,
        role: u.role,
        hook: u.hook,
        voices: u.voices,
        density: u.density,
        loud: u.loud,
        run: u.run,
        runLength: u.runLength,
        occurrence: u.occurrence,
        lastOccurrence: u.lastOccurrence,
        counter,
      })
      frames = end
    }
  }

  const fade = overlapFrames(channel, tempo)
  const duration = (frames - fade) / SR
  const patterns: Record<number, number[][][]> = drumming
  const drums = patterns[performers[groove]]
  return {
    meta: { ...meta, duration },
    bars,
    form,
    fade,
    side: 0,
    main: palette.keys,
    lead: palette.lead,
    palette,
    drums,
    offset,
    swing,
    hue,
  }
}
