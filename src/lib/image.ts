import { byteToLinear, linearToLab } from './color.ts'

/** Anything shaped like ImageData, so the pipeline also runs outside the browser. */
export interface PixelSource {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

/** Square image in CIELAB, one channel per array, row-major. */
export interface LabImage {
  size: number
  L: Float32Array
  a: Float32Array
  b: Float32Array
  /** Optional 0..1 share of each cell covered by the person (from background removal). */
  mask?: Float32Array
  /** Optional 0..1 share of each cell that is face skin; tone levels are taken from here. */
  face?: Float32Array
}

/**
 * Area-average `src` down to `size`x`size` cells. Averaging happens in linear light,
 * which keeps thin bright/dark features (eyes, hair strands) at the right brightness.
 * Transparent pixels are composited on white.
 */
export function downsampleToLab(src: PixelSource, size: number): LabImage {
  const { width, height, data } = src
  const n = size * size
  const out: LabImage = { size, L: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n) }
  for (let cy = 0; cy < size; cy++) {
    const y0 = Math.floor((cy * height) / size)
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / size))
    for (let cx = 0; cx < size; cx++) {
      const x0 = Math.floor((cx * width) / size)
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / size))
      let r = 0
      let g = 0
      let b = 0
      let count = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4
          const alpha = data[i + 3] / 255
          r += byteToLinear(data[i]) * alpha + (1 - alpha)
          g += byteToLinear(data[i + 1]) * alpha + (1 - alpha)
          b += byteToLinear(data[i + 2]) * alpha + (1 - alpha)
          count++
        }
      }
      const [L, A, B] = linearToLab(r / count, g / count, b / count)
      const o = cy * size + cx
      out.L[o] = L
      out.a[o] = A
      out.b[o] = B
    }
  }
  return out
}

/** Average of one channel (0 = red) per cell, 0..1. Used for the segmentation masks. */
export function downsampleMask(src: PixelSource, size: number, channel = 0): Float32Array {
  const { width, height, data } = src
  const out = new Float32Array(size * size)
  for (let cy = 0; cy < size; cy++) {
    const y0 = Math.floor((cy * height) / size)
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / size))
    for (let cx = 0; cx < size; cx++) {
      const x0 = Math.floor((cx * width) / size)
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / size))
      let sum = 0
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += data[(y * width + x) * 4 + channel]
      out[cy * size + cx] = sum / ((y1 - y0) * (x1 - x0) * 255)
    }
  }
  return out
}

/** Separable Gaussian blur of a square single-channel image, edges clamped. */
export function gaussianBlur(src: Float32Array, size: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3))
  const kernel = new Float32Array(radius * 2 + 1)
  let sum = 0
  for (let i = -radius; i <= radius; i++) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma))
    kernel[i + radius] = w
    sum += w
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum

  const clamp = (v: number) => (v < 0 ? 0 : v >= size ? size - 1 : v)
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = 0
      for (let k = -radius; k <= radius; k++) acc += src[y * size + clamp(x + k)] * kernel[k + radius]
      tmp[y * size + x] = acc
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = 0
      for (let k = -radius; k <= radius; k++) acc += tmp[clamp(y + k) * size + x] * kernel[k + radius]
      out[y * size + x] = acc
    }
  }
  return out
}

export function percentile(values: Float32Array, p: number): number {
  const sorted = Float32Array.from(values).sort()
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))
  return sorted[idx]
}
