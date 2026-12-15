// Short early reflections and a damped, diffuse tail. The room persists across blocks.
export function room(jazz: boolean, narrow = false) {
  const lengths = [1087, 1283, 1559, 1811]
  const [a, b, c, d] = lengths.map((n) => new Float32Array(n))
  const early = new Float32Array(997)
  let i = 0,
    j = 0,
    k = 0,
    l = 0,
    m = 0,
    A = 0,
    B = 0,
    C = 0,
    D = 0,
    hp = 0,
    loL = 0,
    loR = 0
  // Non-coincident early reflections. Send only the signal above the
  // bass range to the side channel so the kick stays centered in mono.
  const walls = new Float32Array(1024)
  let wall = 0,
    sub = 0,
    side = 0,
    power = 0,
    compression = 1,
    low = 0,
    lower = 0
  const fb = jazz ? 0.325 : 0.27,
    wet = jazz ? 0.245 : 0.185
  return (left: Float32Array, right: Float32Array, count: number, trim: number) => {
    for (let n = 0; n < count; n++) {
      const L = left[n],
        R = right[n],
        send = (L + R) * 0.5
      hp += 0.035 * (send - hp)
      const x = send - hp
      const e1 = early[(m + 542) % 997],
        e2 = early[(m + 368) % 997],
        e3 = early[m]
      early[m] = x
      m = (m + 1) % 997
      A += 0.47 * (a[i] - A)
      B += 0.47 * (b[j] - B)
      C += 0.47 * (c[k] - C)
      D += 0.47 * (d[l] - D)
      a[i] = x + fb * (A + B + C + D)
      b[j] = e1 + fb * (A - B + C - D)
      c[k] = e2 + fb * (A + B - C - D)
      d[l] = e3 + fb * (A - B - C + D)
      i = (i + 1) % 1087
      j = (j + 1) % 1283
      k = (k + 1) % 1559
      l = (l + 1) % 1811
      loL += 0.26 * (L - loL)
      loR += 0.26 * (R - loR)
      sub += 0.036 * (send - sub)
      walls[wall] = send - sub
      side +=
        0.48 *
        (walls[(wall + 703) & 1023] * 0.143 -
          walls[(wall + 519) & 1023] * 0.115 +
          walls[(wall + 207) & 1023] * 0.069 -
          side)
      wall = (wall + 1) & 1023
      const edge = wet * 0.5 * (A + C - D)
      const wetLeft = L + 0.39 * (L - loL) + wet * (e1 + 0.53 * e3) + edge + side
      const wetRight = R + 0.39 * (R - loR) + wet * (e2 + 0.39 * e3 + 0.5 * (B + D - C)) - side
      const mono = (wetLeft + wetRight) * 0.5
      let wide = (wetLeft - wetRight) * 0.572
      if (narrow) {
        // A worn record keeps its bass in the centre of the groove.
        low += 0.035 * (wide - low)
        lower += 0.035 * (low - lower)
        wide -= lower
      }
      power += 0.0012 * (trim * trim * 0.5 * (wetLeft * wetLeft + wetRight * wetRight) - power)
      const desired = power > 0.043 ? Math.max(0.69, (0.043 / power) ** 0.225) : 1
      compression += (desired < compression ? 0.0021 : 0.00022) * (desired - compression)
      left[n] = limit(trim * compression * (mono + wide))
      right[n] = limit(trim * compression * (mono - wide))
    }
  }
  function limit(x: number) {
    const level = Math.abs(x)
    return level < 0.57 ? x : Math.sign(x) * (0.57 + 0.315 * Math.tanh((level - 0.57) / 0.315))
  }
}
