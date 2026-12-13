import type { BandMix } from '../shared/band.js'
import type { RenderedBar } from '../shared/messages.js'
import type { BarPosition, Track } from '../shared/music.js'
import { SR } from '../shared/stations.js'

export const utcFrame = () => Date.now() * (SR / 1000)
type TimedTrack = Track & { start: number }
interface ScheduledBar extends BarPosition {
  when: number
  start: number
  end: number
  track: TimedTrack | null
  mix: BandMix
}
type Bus = GainNode & { fade: number; when: number }
type Source = AudioBufferSourceNode & { bus: Bus; when: number }

// All times here are seconds on the audio device's clock. A bar may already
// be partway through when the source starts during a live join.
export class Scheduler {
  readonly ctx = new AudioContext({ latencyHint: 'playback' })
  readonly mixer = this.ctx.createGain()
  readonly scope = this.ctx.createAnalyser()
  readonly sources = new Set<Source>()
  readonly pending: ScheduledBar[] = []
  ahead = 0
  now: TimedTrack | null = null
  bar: ScheduledBar | null = null
  audible: Bus | null = null
  private stream: Bus | null = null
  private joining: Track | null = null

  constructor(volume: number) {
    this.scope.fftSize = 1024
    this.scope.connect(this.mixer)
    this.mixer.connect(this.ctx.destination)
    this.mixer.gain.value = volume
  }

  get loaded() {
    return this.stream !== null && this.stream === this.audible
  }

  listeningTime() {
    const { ctx } = this
    const output = ctx.getOutputTimestamp?.()
    if (output?.performanceTime && output.contextTime !== undefined) {
      const age = (performance.now() - output.performanceTime) / 1000
      // The first timestamp on resume can still be from before suspension.
      if (age < Math.max(0.05, 2 * (ctx.baseLatency ?? 0)))
        return Math.min(ctx.currentTime, output.contextTime + age)
    }
    return ctx.currentTime - (ctx.outputLatency || 0)
  }

  // Publish only the bars that have reached the speakers.
  advance(clock: number) {
    while (this.pending.length && clock >= this.pending[0].when) {
      const bar = this.pending.shift()!
      this.bar = bar
      if (bar.track) this.now = bar.track
      // After an underrun the silence between bars must not count as music.
      if (this.now) this.now.start = bar.start - bar.offset / SR
    }
  }

  // The device can be ahead of the visible playhead, especially on Bluetooth.
  // Leave everything it has started alone, including a queued track change.
  editPoint() {
    let bar = this.bar
    let track = this.now
    for (const queued of this.pending) {
      if (bar && queued.when > this.ctx.currentTime + 0.03) break
      bar = queued
      track = queued.track ?? track
    }
    return bar && track && { bar, track }
  }

  // Keep the entire old queue playable until the replacement is ready.
  // If the device beat us to the downbeat, retry on the following bar.
  replace(when: number, block: RenderedBar) {
    if (this.ahead <= when) return true
    if (when < this.ctx.currentTime + 0.03) return false
    for (const source of this.sources) {
      if (source.bus !== this.stream || source.when < when) continue
      if (source.when === when && source.buffer) {
        // Blend the old room tail into the reconstructed one for 15 ms.
        const frames = Math.min(Math.round(SR * 0.015), source.buffer.length, block.left.length)
        for (const [side, samples] of [block.left, block.right].entries()) {
          const old = source.buffer.getChannelData(side)
          for (let i = 0; i < frames; i++) samples[i] = old[i] + (samples[i] - old[i]) * (i / frames)
        }
      }
      source.onended = null
      source.stop()
      source.disconnect()
      this.sources.delete(source)
    }
    while (this.pending.length && this.pending.at(-1)!.when >= when) this.pending.pop()
    this.ahead = when
    return true
  }

  private release(bus: Bus, when: number) {
    let playing = false
    for (const source of this.sources) {
      if (source.bus !== bus) continue
      playing = true
      source.stop(when)
    }
    if (!playing) bus.disconnect()
  }

  private reset() {
    this.now = this.bar = this.joining = null
    this.pending.length = 0
    this.ahead = 0
  }

  discard() {
    const buses = new Set([this.audible, this.stream])
    for (const source of this.sources) {
      buses.add(source.bus)
      source.onended = null
      source.stop()
      source.disconnect()
    }
    this.sources.clear()
    for (const bus of buses) bus?.disconnect()
    this.stream = this.audible = null
    this.reset()
  }

  select(fade: number) {
    if (this.stream && !this.loaded) this.stream.disconnect()
    this.reset()
    this.stream = Object.assign(this.ctx.createGain(), { fade, when: 0 })
    this.stream.connect(this.scope)
  }

  private transition(stream: Bus, start: number, live: boolean) {
    const old = this.audible
    if (old) {
      const t = this.ctx.currentTime
      if (old.when > t) {
        // A rapid second switch can supersede an intro before its first sample.
        this.release(old, t)
      } else {
        const level = old.gain.value
        if (old.gain.cancelAndHoldAtTime) old.gain.cancelAndHoldAtTime(t)
        else old.gain.cancelScheduledValues(t)
        old.gain.setValueAtTime(level, t)
        old.gain.linearRampToValueAtTime(0, start + stream.fade)
        this.release(old, start + stream.fade)
      }
    }
    stream.when = start
    if (old || live) {
      stream.gain.value = 0
      stream.gain.setValueAtTime(0, start)
      stream.gain.linearRampToValueAtTime(1, start + (old ? stream.fade : 0.055))
    }
    this.audible = stream
  }

  schedule(data: RenderedBar, live: boolean, mix: BandMix, ended: () => void) {
    const { ctx, stream } = this
    if (!stream) throw Error('No station selected')
    const { left, right, bar } = data
    let track = data.track
    let start = Math.max(this.ahead, ctx.currentTime + 0.03)
    let offset = 0
    if (live && !this.loaded) {
      // Measure again after decoding and synthesis. Skip a nearly finished
      // block while retaining its metadata for the following bar.
      this.joining = track || this.joining
      if (this.joining?.utc === undefined) return 'rejoin'
      const barStart = this.listeningTime() + (this.joining.utc + bar.offset - utcFrame()) / SR
      const delay = start - barStart
      if (delay < -0.5 || delay > left.length / SR + 1) return 'rejoin'
      if (delay >= left.length / SR - 0.09) return 'skip'
      start = Math.max(start, barStart)
      offset = start - barStart
      track = this.joining
      this.joining = null
    }
    const buffer = ctx.createBuffer(2, left.length, SR)
    buffer.copyToChannel(left, 0)
    buffer.copyToChannel(right, 1)
    const source = Object.assign(ctx.createBufferSource(), { bus: stream, when: start })
    source.buffer = buffer
    source.connect(stream)
    this.sources.add(source)
    source.onended = () => {
      source.disconnect()
      this.sources.delete(source)
      if (stream !== this.audible && ![...this.sources].some((other) => other.bus === stream)) {
        stream.disconnect()
      }
      ended()
    }
    const origin = start - offset
    this.pending.push({
      ...bar,
      mix,
      when: start,
      start: origin,
      end: origin + buffer.duration,
      track: track && { ...track, start: origin - bar.offset / SR },
    })
    if (!this.loaded) this.transition(stream, start, live)
    source.start(start, offset)
    this.ahead = origin + buffer.duration
    return 'scheduled'
  }
}
