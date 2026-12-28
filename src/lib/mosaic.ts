import { gaussianBlur, percentile, type LabImage } from './image.ts'
import { quantize, type DitherMethod, type QuantizeResult } from './quantize.ts'
import { PALETTE, YELLOW_INDEX, type ColorId, type Inventory } from './palette.ts'

/**
 * How yellow is used:
 * - tone: treated as one more brightness step between light grey and white (warm skin highlights)
 * - color: only where the photo is actually yellowish (blond hair, warm light)
 * - off: never
 */
export type YellowMode = 'tone' | 'color' | 'off'

/** Background fill behind the person: one colour, or two in a pattern like the official app's. */
export type BackgroundPattern = 'solid' | 'stripes' | 'zigzag' | 'rays'

export const BACKGROUND_PATTERNS: BackgroundPattern[] = ['solid', 'stripes', 'zigzag', 'rays']

export interface MosaicSettings {
  autoLevels: boolean
  /** -50..50 */
  brightness: number
  /** -50..50 */
  contrast: number
  /** 0.5..2, >1 brightens midtones */
  gamma: number
  /** 0..1.5, large-radius unsharp mask: separates face from background, defines cheeks/jaw */
  localContrast: number
  /** 0..2, small-radius unsharp mask: eyes, eyebrows, lips */
  sharpen: number
  dither: DitherMethod
  /** 0..1 */
  ditherStrength: number
  serpentine: boolean
  /** 0..2 passes */
  cleanup: number
  yellowMode: YellowMode
  /** 0..1, how readily yellow is picked in 'tone' mode */
  yellowAmount: number
  /** 0..3, chroma boost used when yellowMode is 'color' */
  saturation: number
  /** Solid colour behind the person (needs the person mask), or keep the photo's background. */
  background: ColorId | 'none'
  backgroundPattern: BackgroundPattern
  /** Second colour of a background pattern. */
  patternColor: ColorId
  /** 0.2..0.8, share of a cell that must be person to count as subject */
  maskThreshold: number
}

/**
 * Default look: the person cut out on a flat yellow background, face in black,
 * greys and white with clean flat areas. Yellow stays out of the face so the
 * silhouette reads from across the room.
 */
export const DEFAULT_SETTINGS: MosaicSettings = {
  autoLevels: true,
  brightness: 0,
  contrast: 10,
  gamma: 0.8,
  localContrast: 0.6,
  sharpen: 0.7,
  dither: 'none',
  ditherStrength: 0.5,
  serpentine: true,
  cleanup: 1,
  yellowMode: 'off',
  yellowAmount: 0.3,
  saturation: 1.5,
  background: 'yellow',
  backgroundPattern: 'solid',
  patternColor: 'black',
  maskThreshold: 0.5,
}

/** Display names live in src/i18n as `preset.<id>`. */
export interface Preset {
  id: PresetId
  settings: Partial<MosaicSettings>
}

export type PresetId =
  | 'poster'
  | 'poster-soft'
  | 'poster-bold'
  | 'balanced'
  | 'fine'
  | 'pattern'
  | 'yellow-tone'
  | 'yellow-color'

/** Starting points shown side by side, so picking a good look is one click. */
export const PRESETS: Preset[] = [
  { id: 'poster', settings: {} },
  { id: 'poster-soft', settings: { dither: 'atkinson', ditherStrength: 0.45, cleanup: 0, contrast: 10 } },
  { id: 'poster-bold', settings: { contrast: 30, localContrast: 1, sharpen: 0.9 } },
  { id: 'balanced', settings: { dither: 'atkinson', ditherStrength: 0.8, cleanup: 0, contrast: 10, localContrast: 0.6, sharpen: 0.5 } },
  { id: 'fine', settings: { dither: 'jarvis', ditherStrength: 0.75, cleanup: 0, contrast: 10, sharpen: 0.8 } },
  { id: 'pattern', settings: { dither: 'bayer', ditherStrength: 0.9, cleanup: 0, contrast: 10 } },
  { id: 'yellow-tone', settings: { yellowMode: 'tone', yellowAmount: 1, dither: 'atkinson', ditherStrength: 0.6, cleanup: 0 } },
  { id: 'yellow-color', settings: { yellowMode: 'color', saturation: 2, dither: 'atkinson', ditherStrength: 0.6, cleanup: 0 } },
]

/** Preset look on top of the defaults; the background choices are kept from `base`. */
export function withPreset(preset: Preset, base: MosaicSettings = DEFAULT_SETTINGS): MosaicSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...preset.settings,
    background: base.background,
    backgroundPattern: base.backgroundPattern,
    patternColor: base.patternColor,
    maskThreshold: base.maskThreshold,
  }
}

function enabledColors(settings: MosaicSettings, inventory: Inventory): boolean[] {
  return inventory.enabled.map((on, i) => on && !(i === YELLOW_INDEX && settings.yellowMode === 'off'))
}

/** Squared-L* cost that keeps yellow out at yellowAmount = 0 in 'tone' mode. */
const YELLOW_MAX_COST = 600

/** Band width and repeat of the stripes and zigzag, in studs. */
const BAND = 3
const PERIOD = 12
const RAYS = 16

/** Whether cell (x, y) gets the pattern colour; (cx, cy) is where rays start from. */
function inPattern(pattern: BackgroundPattern, x: number, y: number, cx: number, cy: number): boolean {
  switch (pattern) {
    case 'solid':
      return false
    case 'stripes':
      return (x + y) % PERIOD < BAND
    case 'zigzag':
      return (y + Math.abs((x % (PERIOD + PERIOD / 3)) - (PERIOD * 2) / 3)) % PERIOD < BAND
    case 'rays': {
      const angle = Math.atan2(y + 0.5 - cy, x + 0.5 - cx) + Math.PI
      return Math.floor((angle / (2 * Math.PI)) * RAYS) % 2 === 0
    }
  }
}

/** Centre of the face (or the person) in cells, so rays come out from behind the head. */
function subjectCentre(src: LabImage): [number, number] {
  const weights = src.face?.some((v) => v >= 0.5) ? src.face : src.mask
  let sx = 0
  let sy = 0
  let total = 0
  if (weights) {
    for (let i = 0; i < weights.length; i++) {
      sx += (i % src.size) * weights[i]
      sy += Math.floor(i / src.size) * weights[i]
      total += weights[i]
    }
  }
  return total > 0 ? [sx / total + 0.5, sy / total + 0.5] : [src.size / 2, src.size / 2]
}

/**
 * Background cells forced to the background colour (or pattern), or undefined when
 * there is no mask or no background colour. Thresholds the mask, then a majority pass
 * removes single-cell holes and islands along the outline.
 */
export function backgroundCells(src: LabImage, settings: MosaicSettings): Int8Array | undefined {
  if (!src.mask || settings.background === 'none') return undefined
  const color = PALETTE.findIndex((c) => c.id === settings.background)
  const second = PALETTE.findIndex((c) => c.id === settings.patternColor)
  const [cx, cy] = subjectCentre(src)
  const { size, mask } = src
  const subject = Array.from(mask, (m) => m >= settings.maskThreshold)
  const fixed = new Int8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      let same = 0
      let total = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
          total++
          if (subject[ny * size + nx] === subject[i]) same++
        }
      }
      const isSubject = same <= 1 && total >= 5 ? !subject[i] : subject[i]
      fixed[i] = isSubject ? -1 : inPattern(settings.backgroundPattern, x, y, cx, cy) ? second : color
    }
  }
  return fixed
}

/** Brightness/contrast work on the photo; returns a new image already mapped into the palette's L* range. */
export function applyTone(src: LabImage, settings: MosaicSettings, enabled: boolean[], fixed?: Int8Array): LabImage {
  const { size } = src
  let L = Float32Array.from(src.L)

  if (fixed) {
    // Levels come from the person only, and the old background is replaced by the
    // person's mean so the blurs below don't pull the outline towards it.
    const subjectL = L.filter((_, i) => fixed[i] < 0)
    if (subjectL.length) {
      const mean = subjectL.reduce((s, v) => s + v, 0) / subjectL.length
      for (let i = 0; i < L.length; i++) if (fixed[i] >= 0) L[i] = mean
    }
  }

  if (settings.localContrast > 0) {
    const blurred = gaussianBlur(L, size, size / 12)
    for (let i = 0; i < L.length; i++) L[i] += settings.localContrast * (L[i] - blurred[i])
  }
  if (settings.sharpen > 0) {
    const blurred = gaussianBlur(L, size, 0.8)
    const sharp = new Float32Array(L.length)
    for (let i = 0; i < L.length; i++) sharp[i] = L[i] + settings.sharpen * (L[i] - blurred[i])
    L = sharp
  }

  if (settings.autoLevels) {
    // After sharpening, so the boosted edges are included instead of clipping to white.
    // Prefer the face: its skin gets the whole grey range, and darker hair, beard and
    // clothes fall to black, which is what makes the portrait read.
    const face = src.face
    const faceCells = face ? L.filter((_, i) => face[i] >= 0.5 && (!fixed || fixed[i] < 0)) : new Float32Array(0)
    const levelsFrom = faceCells.length >= 40 ? faceCells : fixed ? L.filter((_, i) => fixed[i] < 0) : L
    const lo = levelsFrom.length ? percentile(levelsFrom, 0.01) : 0
    const hi = levelsFrom.length ? percentile(levelsFrom, 0.99) : 100
    const range = Math.max(1, hi - lo)
    for (let i = 0; i < L.length; i++) L[i] = ((L[i] - lo) / range) * 100
  }

  const contrast = 1 + settings.contrast / 100
  const invGamma = 1 / settings.gamma
  const enabledL = PALETTE.filter((_, i) => enabled[i]).map((c) => c.lab[0])
  const minL = Math.min(...enabledL)
  const maxL = Math.max(...enabledL)
  for (let i = 0; i < L.length; i++) {
    let v = (L[i] - 50) * contrast + 50 + settings.brightness
    v = Math.min(100, Math.max(0, v))
    v = 100 * Math.pow(v / 100, invGamma)
    L[i] = minL + ((maxL - minL) * v) / 100
  }

  const sat = settings.yellowMode === 'color' ? settings.saturation : 1
  return { size, L, a: src.a.map((v) => v * sat), b: src.b.map((v) => v * sat) }
}

export function generateMosaic(src: LabImage, settings: MosaicSettings, inventory: Inventory): QuantizeResult {
  const enabled = enabledColors(settings, inventory)
  const fixed = backgroundCells(src, settings)
  const toned = applyTone(src, settings, enabled, fixed)
  return quantize(toned, {
    fixed,
    method: settings.dither,
    strength: settings.ditherStrength,
    serpentine: settings.serpentine,
    chromaWeight: settings.yellowMode === 'color' ? 1 : 0,
    cleanup: settings.cleanup,
    bias: PALETTE.map((_, i) =>
      i === YELLOW_INDEX && settings.yellowMode === 'tone' ? (1 - settings.yellowAmount) ** 2 * YELLOW_MAX_COST : 0,
    ),
    palette: PALETTE.map((c) => c.lab),
    enabled,
    limits: inventory.limits,
  })
}
