import type { LabImage } from './image.ts'
import type { Lab } from './color.ts'

export type DitherMethod = 'none' | 'floyd-steinberg' | 'atkinson' | 'jarvis' | 'sierra' | 'bayer'

export const DITHER_METHODS: DitherMethod[] = ['none', 'floyd-steinberg', 'atkinson', 'jarvis', 'sierra', 'bayer']

/** Taps are [dx, dy, weight]. */
interface Kernel {
  divisor: number
  taps: [number, number, number][]
}

const KERNELS: Partial<Record<DitherMethod, Kernel>> = {
  'floyd-steinberg': {
    divisor: 16,
    taps: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]],
  },
  // Atkinson only spreads 6/8 of the error: crisper, higher-contrast faces.
  atkinson: {
    divisor: 8,
    taps: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]],
  },
  jarvis: {
    divisor: 48,
    taps: [
      [1, 0, 7], [2, 0, 5],
      [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3],
      [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1],
    ],
  },
  sierra: {
    divisor: 32,
    taps: [
      [1, 0, 5], [2, 0, 3],
      [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2],
      [-1, 2, 2], [0, 2, 3], [1, 2, 2],
    ],
  },
}

const BAYER_8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
]

export interface QuantizeOptions {
  method: DitherMethod
  /** 0..1, how much of the quantisation error is carried to neighbours. */
  strength: number
  serpentine: boolean
  /** Weight of the Lab chroma channels against lightness when matching colours. 0 = match on brightness only. */
  chromaWeight: number
  /** Speckle-removal passes after quantising. */
  cleanup: number
  /** Fixed extra matching cost per colour, to make a colour rarer without disabling it. */
  bias: number[]
  palette: Lab[]
  /** Colours allowed for free cells. */
  enabled: boolean[]
  limits: number[]
  /** Per cell: a palette index to force (e.g. the background), or -1 to quantise normally. */
  fixed?: Int8Array
}

export interface QuantizeResult {
  indices: Uint8Array
  counts: number[]
  /** False when the enabled colours cannot cover the grid within their limits. */
  feasible: boolean
  /** Colour indices whose forced cells alone already exceed the limit. */
  fixedOverflow: number[]
}

function nearest(L: number, a: number, b: number, opts: QuantizeOptions, penalty: number[]): number {
  let best = -1
  let bestD = Infinity
  for (let c = 0; c < opts.palette.length; c++) {
    if (!opts.enabled[c]) continue
    const p = opts.palette[c]
    const dL = L - p[0]
    const da = a - p[1]
    const db = b - p[2]
    const d = dL * dL + opts.chromaWeight * (da * da + db * db) + opts.bias[c] + penalty[c]
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}

function quantizeOnce(img: LabImage, opts: QuantizeOptions, penalty: number[]): Uint8Array {
  const { size } = img
  const L = Float32Array.from(img.L)
  const A = img.a
  const B = img.b
  const out = new Uint8Array(size * size)
  const kernel = KERNELS[opts.method]
  const fixed = opts.fixed

  if (opts.method === 'bayer') {
    const enabledL = opts.palette.filter((_, i) => opts.enabled[i]).map((p) => p[0]).sort((x, y) => x - y)
    const spread = enabledL.length > 1 ? (enabledL[enabledL.length - 1] - enabledL[0]) / (enabledL.length - 1) : 0
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        if (fixed && fixed[i] >= 0) {
          out[i] = fixed[i]
          continue
        }
        const t = (BAYER_8[(y % 8) * 8 + (x % 8)] + 0.5) / 64 - 0.5
        out[i] = nearest(L[i] + t * spread * opts.strength, A[i], B[i], opts, penalty)
      }
    }
    return out
  }

  for (let y = 0; y < size; y++) {
    const reverse = opts.serpentine && y % 2 === 1
    for (let step = 0; step < size; step++) {
      const x = reverse ? size - 1 - step : step
      const i = y * size + x
      if (fixed && fixed[i] >= 0) {
        out[i] = fixed[i]
        continue
      }
      const c = nearest(L[i], A[i], B[i], opts, penalty)
      out[i] = c
      if (!kernel || opts.strength <= 0) continue
      const p = opts.palette[c]
      // Only brightness error is diffused. Diffusing chroma turns a faint colour cast
      // (sepia, warm light) into yellow plates sprinkled all over the background.
      const eL = (L[i] - p[0]) * opts.strength
      for (const [dx0, dy, w] of kernel.taps) {
        const dx = reverse ? -dx0 : dx0
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || nx >= size || ny >= size) continue
        const j = ny * size + nx
        // Forced cells never absorb error, so the edge of the subject stays clean.
        if (fixed && fixed[j] >= 0) continue
        const k = w / kernel.divisor
        // Clamp so a long run of out-of-gamut error cannot snowball across the image.
        L[j] = Math.min(130, Math.max(-30, L[j] + eL * k))
      }
    }
  }
  return out
}

/** Replace isolated cells with the colour that dominates their neighbourhood. */
function removeSpeckles(
  indices: Uint8Array,
  size: number,
  passes: number,
  enabled: boolean[],
  fixed?: Int8Array,
): Uint8Array {
  let cur = indices
  for (let pass = 0; pass < passes; pass++) {
    const next = Uint8Array.from(cur)
    const votes = new Array<number>(enabled.length)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        if (fixed && fixed[i] >= 0) continue
        const c = cur[i]
        votes.fill(0)
        let sameOrthogonal = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
            const nc = cur[ny * size + nx]
            votes[nc]++
            if (nc === c && (dx === 0 || dy === 0)) sameOrthogonal++
          }
        }
        if (sameOrthogonal > 0) continue
        let best = c
        for (let k = 0; k < votes.length; k++) if (votes[k] > votes[best]) best = k
        if (best !== c && votes[best] >= 5 && enabled[best]) next[i] = best
      }
    }
    cur = next
  }
  return cur
}

function countColors(indices: Uint8Array, n: number): number[] {
  const counts = new Array<number>(n).fill(0)
  for (const c of indices) counts[c]++
  return counts
}

/** Rough squared L* gap between neighbouring palette colours; scales the inventory penalty. */
const PENALTY_SCALE = 400

/**
 * Quantise to the palette while respecting how many plates of each colour exist.
 * Colours over their limit get a distance penalty (and colours under it lose
 * theirs again) and the image is re-quantised, so any shortfall is spread over the
 * whole picture instead of running out halfway down the plate. The first result
 * that fits is kept: it is the one that needed the least distortion.
 */
export function quantize(img: LabImage, opts: QuantizeOptions): QuantizeResult {
  const n = opts.palette.length
  const total = img.size * img.size
  const fixedCounts = new Array<number>(n).fill(0)
  let free = total
  if (opts.fixed) {
    for (const c of opts.fixed) {
      if (c < 0) continue
      fixedCounts[c]++
      free--
    }
  }
  const fixedOverflow = fixedCounts.flatMap((count, c) => (count > opts.limits[c] ? [c] : []))
  const capacity = opts.limits.reduce((s, l, c) => s + (opts.enabled[c] ? Math.max(0, l - fixedCounts[c]) : 0), 0)
  const feasible = capacity >= free && (free === 0 || opts.enabled.some(Boolean)) && fixedOverflow.length === 0
  const penalty = new Array<number>(n).fill(0)

  let best: { indices: Uint8Array; counts: number[]; excess: number } | null = null
  for (let iter = 0; iter < 100; iter++) {
    const indices = removeSpeckles(quantizeOnce(img, opts, penalty), img.size, opts.cleanup, opts.enabled, opts.fixed)
    const counts = countColors(indices, n)
    const excess = counts.reduce((s, count, c) => s + Math.max(0, count - opts.limits[c]), 0)
    if (!best || excess < best.excess) best = { indices, counts, excess }
    if (excess === 0 || !feasible) break
    const rate = 0.6 * Math.pow(0.97, iter)
    for (let c = 0; c < n; c++) {
      if (!opts.enabled[c]) continue
      const pressure = (counts[c] - opts.limits[c]) / opts.limits[c]
      // Under-limit colours relax faster than over-limit ones tighten, which stops
      // every penalty ratcheting up together.
      penalty[c] = Math.max(0, penalty[c] + rate * PENALTY_SCALE * (pressure > 0 ? pressure + 0.05 : pressure * 0.5))
    }
  }
  return { indices: best!.indices, counts: best!.counts, feasible: feasible && best!.excess === 0, fixedOverflow }
}
