import { $ } from '../../shared/dom.js'
import type { makeLoop, Sound } from './scenes.js'

interface Layer {
  source: AudioBufferSourceNode
  level: GainNode
}

type Loop = ReturnType<typeof makeLoop>

// The room belongs to the listener. It shares the master gain and device
// clock but never replaces bars or changes the band's random choices.
export class Ambience {
  private output?: GainNode
  private worker?: Worker
  private pending = new Set<Sound>()
  private playing = new Map<Sound, Layer>()
  private levels = new Map<Sound, number>()

  constructor(private onError: (sound: Sound) => void) {}

  connect(output?: GainNode) {
    if (this.output === output) return
    this.stopWorker()
    for (const { source, level } of this.playing.values()) {
      source.stop()
      level.disconnect()
    }
    this.playing.clear()
    this.output = output
    if (output) for (const sound of this.levels.keys()) this.prepare(sound)
  }

  set(sound: Sound, volume: number) {
    if (volume) this.levels.set(sound, volume)
    else this.levels.delete(sound)
    const layer = this.playing.get(sound)
    if (layer) {
      const { source, level } = layer
      const { currentTime, state } = source.context
      if (state === 'running') level.gain.setTargetAtTime(volume, currentTime, 0.035)
      else {
        level.gain.cancelScheduledValues(currentTime)
        level.gain.setValueAtTime(volume, currentTime)
      }
      if (!volume) {
        this.playing.delete(sound)
        source.stop(state === 'running' ? currentTime + 0.23 : currentTime)
      }
    } else if (volume && this.output && !this.pending.has(sound)) {
      this.prepare(sound)
    }
    if (!this.levels.size) this.stopWorker()
  }

  private stopWorker() {
    this.worker?.terminate()
    this.worker = undefined
    this.pending.clear()
  }

  private prepare(sound: Sound) {
    // Generate each enabled loop once, off the UI and music threads. The
    // browser can then play it without timers, even in a background tab.
    this.pending.add(sound)
    try {
      if (!this.worker) {
        const script = new Blob([$('#ambience').textContent], { type: 'text/javascript' })
        const url = URL.createObjectURL(script)
        try {
          this.worker = new Worker(url)
        } finally {
          URL.revokeObjectURL(url)
        }
        const worker = this.worker
        worker.onmessage = ({ data }: MessageEvent<Loop>) => {
          if (worker !== this.worker) return
          this.pending.delete(data.sound)
          if (!this.pending.size) this.stopWorker()
          const volume = this.levels.get(data.sound)
          if (volume && this.output) this.play(this.output, data, volume)
        }
        worker.onerror = () => {
          if (worker === this.worker) this.fail()
        }
      }
      this.worker.postMessage(sound)
    } catch {
      this.fail()
    }
  }

  private fail() {
    const failed = [...this.pending]
    this.stopWorker()
    for (const sound of failed) {
      this.levels.delete(sound)
      this.onError(sound)
    }
  }

  private play(output: GainNode, { sound, rate, left, right }: Loop, volume: number) {
    const ctx = output.context
    const buffer = ctx.createBuffer(2, left.length, rate)
    buffer.copyToChannel(left, 0)
    buffer.copyToChannel(right, 1)
    const source = ctx.createBufferSource()
    const level = ctx.createGain()
    source.buffer = buffer
    source.loop = true
    source.connect(level)
    level.connect(output)
    level.gain.value = 0
    level.gain.setTargetAtTime(volume, ctx.currentTime, 0.06)
    source.onended = () => {
      source.disconnect()
      level.disconnect()
    }
    source.start()
    this.playing.set(sound, { source, level })
  }
}
