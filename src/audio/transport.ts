import { sameMix, type BandMix } from '../shared/band.js'
import type { RenderedBar, RenderRequest } from '../shared/messages.js'
import type { Mixtape, SongInfo, StationId } from '../shared/music.js'
import { SR } from '../shared/stations.js'
import { songInfo } from '../shared/song.js'
import { broadcastAt } from '../radio/broadcast.js'
import { loadInstruments, url } from './banks.js'
import { Scheduler, utcFrame } from './scheduler.js'

type Action = 'live' | 'record' | 'skip' | 'replay' | 'tape' | null
const randomSeed = () => Math.floor(Math.random() * 4294967296)
interface Listener {
  change(): void
  redraw(): void
  track(song: SongInfo, live: boolean): void
  progress(elapsed: number, duration: number): void
  lowPower(): boolean
  volume(): number
}

export class Transport {
  audio: Scheduler | null = null
  job: Worker | null = null
  ready: Promise<void> | null = null
  private request: RenderRequest | null = null
  mix: BandMix = {}
  private rendering: BandMix | null = null
  private replaceAt: number | null = null
  private editTimer?: number
  generation = 0
  busy = false
  active = false
  failed = false
  adaptive = false
  record: SongInfo
  tapeIndex = 0

  constructor(
    public selected: StationId,
    seed: number | null,
    public live: boolean,
    private listener: Listener,
    public tape?: Mixtape,
  ) {
    this.record = live ? broadcastAt(selected, utcFrame()) : songInfo(selected, seed ?? randomSeed())
  }

  get loaded() {
    return !!this.audio?.loaded
  }

  preview() {
    const slot = broadcastAt(this.selected, utcFrame())
    this.record = slot
    return ((slot.end - utcFrame()) * 1000) / SR + 1
  }

  syncTrack() {
    const { audio } = this
    if (!this.active || audio?.ctx.state !== 'running') return
    const clock = audio.listeningTime()
    const previous = audio.now
    audio.advance(clock)
    const { now, bar } = audio
    if (!now || !bar) return
    if (now !== previous) {
      if (now.tapeIndex !== undefined) {
        this.tapeIndex = now.tapeIndex
        this.selected = now.channel
      }
      this.record = now
      this.listener.track(now, this.live)
      if (!document.hidden) this.listener.change()
    }
    const played = Math.min(clock, bar.end) - now.start
    // Rejoin after device sleep, a clock correction or a drained buffer.
    if (this.live && (now.utc === undefined || Math.abs((utcFrame() - now.utc) / SR - played) > 0.35)) {
      this.rejoinLive()
      return
    }
    if (document.hidden) return
    this.listener.progress(Math.max(0, Math.min(now.duration, played)), now.duration)
    return clock
  }

  setMix(mix: BandMix) {
    if (sameMix(this.mix, mix)) return
    this.mix = mix
    this.fill()
  }

  // A background tab may throttle the timer that groups pad taps.
  hide() {
    if (this.editTimer !== undefined) this.fill()
  }

  private clearEdit() {
    clearTimeout(this.editTimer)
    this.editTimer = undefined
  }

  private fail() {
    this.clearEdit()
    this.replaceAt = null
    this.generation++
    this.failed = true
    this.active = this.busy = this.adaptive = false
    this.request = null
    this.job?.terminate()
    this.job = this.ready = null
    if (this.audio) {
      const { ctx } = this.audio
      this.audio.discard()
      ctx.onstatechange = null
      if (ctx.state !== 'closed') ctx.close().catch(() => {})
      this.audio = null
    }
    this.listener.change()
  }

  // Keep one request in flight and queue six seconds plus at most one bar.
  // Source completion drives refills even while the draw loop is asleep.
  private fill() {
    const { audio, job, request } = this
    if (!this.active || !job || this.busy || !request || audio?.ctx.state !== 'running') return
    let next = request
    this.clearEdit()
    if (this.loaded && (!this.rendering || !sameMix(this.mix, this.rendering))) {
      const point = audio.editPoint()
      if (!point) return
      const { bar, track } = point
      // Fold a burst of pad taps into one render. The normal six-second
      // queue still covers this interval, even if the timer is throttled.
      const wait = bar.end - audio.ctx.currentTime - 0.6
      if (wait > 0.005 && audio.ahead > bar.end && !document.hidden) {
        this.editTimer = setTimeout(() => this.fill(), wait * 1000)
        return
      }
      this.replaceAt = bar.end
      next = {
        id: this.generation,
        ch: track.channel,
        seed: track.seed,
        liveFrame: track.utc,
        after: { index: bar.index, mix: bar.mix },
        tape: this.queue(track.tapeIndex),
      }
    } else {
      if (audio.ahead - audio.ctx.currentTime >= 6) return
      if (this.live && 'ch' in next) next.liveFrame = utcFrame()
    }
    if ('ch' in next) {
      this.rendering = this.mix
      next.mix = this.mix
    }
    this.busy = true
    job.postMessage({ ...next, low: this.listener.lowPower() } satisfies RenderRequest)
    this.request = { id: this.generation }
  }

  private rejoinLive() {
    this.audio?.discard()
    this.tune(this.selected, 'live')
    this.listener.change()
  }

  private receive(data: RenderedBar) {
    this.busy = false
    if (data.id !== this.generation || !this.audio) return this.fill()
    const loaded = this.loaded
    const { id } = data
    if (this.replaceAt !== null) {
      const when = this.replaceAt
      this.replaceAt = null
      if (!this.audio.replace(when, data)) {
        this.rendering = null
        return this.fill()
      }
    }
    const result = this.audio.schedule(data, this.live, this.rendering!, () => {
      if (id !== this.generation) return
      this.syncTrack()
      this.fill()
    })
    if (result === 'rejoin') return this.rejoinLive()
    if (result === 'skip') return this.fill()
    if (!loaded || this.adaptive !== data.conserve) {
      this.adaptive = data.conserve
      this.listener.change()
    }
    this.fill()
  }

  private tune(channel: StationId, action: Action, savedSeed?: number) {
    if (!this.audio) throw Error('Audio device unavailable')
    this.clearEdit()
    this.replaceAt = null
    if (channel !== this.selected && !this.tape) this.mix = {}
    const id = ++this.generation
    // Keep the outgoing jacket on Skip until its successor is audible.
    if (this.live) this.record = broadcastAt(channel, utcFrame())
    else if (savedSeed !== undefined || channel !== this.record.channel) {
      this.record = songInfo(channel, savedSeed ?? randomSeed())
    }
    const { seed } = this.record
    this.request = null
    this.selected = channel
    this.audio.select(this.live || action === 'replay' ? 0.14 : 0.65)
    if (!this.job || !this.ready) {
      const worker = new Worker(url)
      this.job = worker
      worker.onmessage = ({ data }: MessageEvent<RenderedBar>) => {
        if (worker === this.job) this.receive(data)
      }
      worker.onerror = () => {
        if (worker === this.job) this.fail()
      }
      this.ready = loadInstruments(worker)
    }
    this.ready
      .then(() => {
        if (id !== this.generation || !this.job) return
        this.request = { id, ch: channel, seed, skip: action === 'skip', tape: this.queue(this.tapeIndex) }
        this.fill()
      })
      .catch((err) => {
        if (id === this.generation) {
          console.error(err)
          this.fail()
        }
      })
  }

  private queue(index?: number) {
    if (this.tape && index !== undefined) return { tracks: this.tape.tracks, index }
  }

  playTape(tape: Mixtape, index = 0) {
    this.tape = tape
    this.tapeIndex = index
    const track = tape.tracks[index]
    return this.play(track.channel, 'tape', track.seed)
  }

  selectStation(ch: StationId) {
    return this.tape ? this.play(ch, 'record', randomSeed()) : this.play(ch)
  }

  async play(ch = this.selected, action: Action = null, savedSeed?: number): Promise<void> {
    if (this.tape && action === 'skip') {
      return this.playTape(this.tape, (this.tapeIndex + 1) % this.tape.tracks.length)
    }
    if (action === 'record' || action === 'live') this.tape = undefined
    let device
    try {
      if (this.audio?.ctx.state === 'closed') this.fail()
      this.failed = false
      if (!this.audio) {
        this.audio = new Scheduler(this.listener.volume())
        const { ctx } = this.audio
        ctx.onstatechange = () => {
          if (ctx.state === 'closed') return this.fail()
          if (this.active && this.live) {
            // A device can restart with the tab still hidden. Drop the old
            // broadcast before it can play. fill() takes fresh UTC on resume.
            if (ctx.state !== 'running') return this.rejoinLive()
            // Both events can arrive after the device is already running.
            this.syncTrack()
          }
          this.fill()
          this.listener.redraw()
        }
      }
      device = this.audio
      if (action) this.live = action === 'live'
      const change = !this.job || action || this.selected !== ch || (this.live && !this.active)
      if (!this.active && change) device.discard()
      this.active = true
      if (change) this.tune(ch, action, savedSeed)
      const starting = device.ctx.resume()
      this.listener.change()
      await starting
      this.fill()
    } catch (err) {
      if (device && device !== this.audio) return
      console.error(err)
      this.fail()
    }
  }

  toggle() {
    if (!this.active || !this.audio) return this.play()
    this.active = false
    this.clearEdit()
    if (this.live) {
      // A paused broadcast follows the station preview and rejoins at wall time.
      this.generation++
      this.request = null
      this.audio.discard()
    }
    const device = this.audio
    device.ctx.suspend().catch(() => {
      if (device === this.audio) this.fail()
    })
    this.listener.change()
  }

  refresh() {
    if (this.active && this.audio?.ctx.state !== 'running') {
      if (this.live) this.audio?.discard()
      return this.play(this.selected, this.live ? 'live' : null)
    }
    this.syncTrack()
    this.listener.change()
  }
}
