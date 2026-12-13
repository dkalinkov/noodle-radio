import { dice } from '../../shared/song.js'

// Independent loop lengths keep the coincidence of drops, voices and wheels rare.
const seconds = { rain: 10.7, shop: 17.3, train: 26.9, vinyl: 10.8 }
export type Sound = keyof typeof seconds
const rate = 16000
const turn = Math.PI * 2

export function makeLoop(sound: Sound, seed: number) {
  const { random, pick } = dice(seed)
  const noise = () => random() * 2 - 1
  const frames = Math.round(seconds[sound] * rate)
  const overlap = Math.round(0.35 * rate)
  const left = new Float32Array(frames + overlap)
  const right = new Float32Array(left.length)
  const duration = left.length / rate

  // Individual drops, ceramic bowls and dust all excite short, damped resonances.
  function ring(at: number, hz: number, decay: number, amount: number, pan: number, glide = 0) {
    const start = Math.round(at * rate)
    const end = Math.min(left.length, start + 6 * decay * rate)
    const fall = Math.exp(-1 / (decay * rate))
    let phase = 0
    for (let i = start; i < end; i++) {
      phase += (turn / rate) * (hz + (glide * (i - start)) / rate)
      const sample = Math.sin(phase) * amount
      left[i] += sample * (1 - pan)
      right[i] += sample * (1 + pan)
      amount *= fall
    }
  }

  function rain() {
    // A diffuse wash behind much closer splashes on the awning and pavement.
    for (const side of [left, right]) {
      let air = 0,
        roof = 0
      for (let i = 0; i < side.length; i++) {
        const n = noise()
        air += 0.46 * (n - air)
        roof += 0.063 * (air - roof)
        side[i] = (air + 1.65 * roof + 0.15 * n) * (0.95 + 0.09 * Math.sin((i * 1.6) / rate))
      }
    }
    for (let at = 0; at < duration; at += 0.001 + 0.018 * random()) {
      const pan = noise() * 0.76
      const size = random() ** 3
      const pitch = 800 + random() * 2400 - 480 * size
      ring(at, pitch, 0.002 + 0.006 * size, 0.22 + size, pan, pitch * 10)
      ring(at, pitch * 1.67, 0.0017, 0.36, pan)
    }
  }

  function shop() {
    // Overlapping groups of syllables. Each diner has a pitch range, vowel
    // resonances and a seat in the room. No recorded speech or words.
    const vowels = [
      [720, 1250],
      [430, 1750],
      [530, 920],
      [350, 2100],
      [320, 830],
    ]
    for (let voice = 0; voice < 12; voice++) {
      const pan = noise() * 0.67
      const pitch = 100 + 130 * random()
      let phase = random()
      let at = random() * 0.45
      while (at < duration) {
        const count = 3 + Math.floor(7 * random())
        const inflection = 0.12 + 0.13 * random()
        for (let s = 0; s < count && at < duration; s++) {
          const len = 0.09 + 0.17 * random()
          const hz = pitch * (1 + inflection * (1 - (2 * s) / count) + noise() * 0.08)
          const strength = 0.25 + 0.75 * random()
          const [a, b] = pick(vowels)
          const first = 1.87 * Math.cos((turn * a) / rate)
          const second = 1.78 * Math.cos((turn * b) / rate)
          let f = 0,
            g = 0,
            h = 0,
            j = 0
          const start = Math.round(at * rate)
          const n = Math.round(len * rate)
          for (let i = 0; i < n && start + i < left.length; i++) {
            phase += (hz * (1.04 - (0.08 * i) / n)) / rate
            const pulse = (phase >= 1 ? 1 : 0) + 0.042 * noise()
            if (phase >= 1) phase--
            const x = pulse + first * f - 0.875 * g
            const y = pulse + second * h - 0.8 * j
            const v = (x - g + 0.55 * (y - j)) * strength * Math.min(1, i / 320, (n - i) / 640)
            g = f
            f = x
            j = h
            h = y
            left[start + i] += v * (1 - pan)
            right[start + i] += v * (1 + pan)
          }
          at += len + random() * 0.024
        }
        at += 0.24 + random() * 1.55
      }
    }
    // A pair of quiet clinks, followed by short reflections off the back wall.
    for (let at = 0.7; at < duration; at += 1.6 + random() * 3) {
      const pan = noise() * 0.6
      const hz = 1280 + 850 * random()
      for (const delay of [0, 0.07 + random() * 0.13]) {
        ring(at + delay, hz, 0.048, 1.65, pan)
        ring(at + delay, hz * 1.71, 0.023, 0.77, pan)
      }
    }
    for (let i = 701; i < left.length; i++) {
      left[i] += 0.36 * right[i - 701] + 0.21 * left[i - 442]
      right[i] += 0.35 * left[i - 621] + 0.23 * right[i - 349]
    }
  }

  function train() {
    // One pass with quiet between trains. Pairs of axles cross a rail joint.
    for (let at = 0.56; at < 9.9; at += 0.94) {
      for (const offset of [0, 0.118, 0.66, 0.778]) {
        ring(at + offset, 95 + 14 * noise(), 0.045, 0.37, 0)
        ring(at + offset, 618 + 44 * noise(), 0.017, 0.1, 0)
      }
    }
    let rolling = 0,
      wind = 0,
      motor = 0
    const direction = random() < 0.5 ? -1 : 1
    for (let i = 0; i < 12 * rate; i++) {
      const t = i / rate
      const distance = (t - 5.2) / 2.25
      const x = Math.tanh(distance)
      const pan = direction * x * 0.72
      const level = Math.min(1, t / 1.6, (12 - t) / 3) / (1 + distance * distance)
      motor += (turn * (169 - x * 11)) / rate
      wind += 0.21 * (noise() - wind)
      rolling += 0.044 * (wind - rolling)
      const body = 2.1 * rolling + 0.41 * wind + 0.075 * Math.sin(motor) + 0.039 * Math.sin(motor * 3.04)
      left[i] = level * (left[i] + body + noise() * 0.035) * (1 - pan)
      right[i] = level * (right[i] + body + noise() * 0.035) * (1 + pan)
    }
  }

  function vinyl() {
    for (const side of [left, right]) {
      let dust = 0
      for (let i = 0; i < side.length; i++) {
        dust += 0.36 * (noise() - dust)
        side[i] = dust * 0.21
      }
    }
    for (let at = 0; at < duration; at += 0.002 + random() * 0.085)
      ring(at, 560 + 3850 * random(), 0.00052, 0.3 + random() ** 4 * 1.2, noise() * 0.65)
    // A small mark passes the stylus once per revolution at 33 1/3 RPM.
    for (let at = 0.55; at < duration; at += 1.8) ring(at, 680, 0.0017, 0.72, 0.13)
  }

  const render = { rain, shop, train, vinyl }
  render[sound]()
  // Crossfade the extra tail into the start at constant power. Place the
  // seam inside continuous sound instead of fading to silence every loop.
  const gain = { rain: 0.051, shop: 0.023, train: 0.074, vinyl: 0.062 }[sound]
  function finish(data: Float32Array<ArrayBuffer>) {
    for (let i = 0; i < overlap; i++) {
      const angle = (0.25 * turn * i) / overlap
      data[i] = data[i + frames] * Math.cos(angle) + data[i] * Math.sin(angle)
    }
    for (let i = 0; i < frames; i++) data[i] = 0.082 * Math.tanh((data[i] * gain) / 0.082)
    return data.subarray(0, frames)
  }
  return { sound, rate, left: finish(left), right: finish(right) }
}
