import { downsampleMask, downsampleToLab, type LabImage } from './image.ts'
import { backgroundCells, type MosaicSettings } from './mosaic.ts'
import { GRID, PALETTE, type Inventory } from './palette.ts'

/** Square crop: centre as a fraction of the image, zoom 1 = the largest square that fits. */
export interface Crop {
  cx: number
  cy: number
  zoom: number
}

export const DEFAULT_CROP: Crop = { cx: 0.5, cy: 0.4, zoom: 1.4 }

/** Source pixels sampled per stud; enough for clean area averaging. */
const SAMPLES_PER_STUD = 8

/** Crop rectangle in image pixels, with the centre clamped so the square stays inside. */
export function cropRect(width: number, height: number, crop: Crop) {
  const size = Math.min(width, height) / crop.zoom
  const x = Math.min(width - size, Math.max(0, crop.cx * width - size / 2))
  const y = Math.min(height - size, Math.max(0, crop.cy * height - size / 2))
  return { x, y, size }
}

export function clampCrop(width: number, height: number, crop: Crop): Crop {
  const zoom = Math.min(8, Math.max(1, crop.zoom))
  const { x, y, size } = cropRect(width, height, { ...crop, zoom })
  return { zoom, cx: (x + size / 2) / width, cy: (y + size / 2) / height }
}

/** Crop `source` (sized like `img`) to the mosaic square at SAMPLES_PER_STUD pixels per stud. */
function cropPixels(source: CanvasImageSource, img: HTMLImageElement, crop: Crop, scale: number): ImageData {
  const px = GRID * SAMPLES_PER_STUD
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, px, px)
  const { x, y, size } = cropRect(img.naturalWidth, img.naturalHeight, crop)
  ctx.drawImage(source, x * scale, y * scale, size * scale, size * scale, 0, 0, px, px)
  return ctx.getImageData(0, 0, px, px)
}

/** `mask` is the person mask from segmentPerson; it may be smaller than the image. */
export function cropToLab(img: HTMLImageElement, crop: Crop, mask?: HTMLCanvasElement | null): LabImage {
  const lab = downsampleToLab(cropPixels(img, img, crop, 1), GRID)
  if (mask) {
    const pixels = cropPixels(mask, img, crop, mask.width / img.naturalWidth)
    lab.mask = downsampleMask(pixels, GRID, 0)
    lab.face = downsampleMask(pixels, GRID, 1)
  }
  return lab
}

/**
 * Crop framing the head like the classic mosaic portrait: face filling about the
 * middle half of the plate, hair reaching the top edge. Null if no face is found.
 */
export function faceCrop(mask: HTMLCanvasElement, img: HTMLImageElement): Crop | null {
  const { width, height } = mask
  const data = mask.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height).data
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 1] < 128) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  }
  if (x1 < 0 || (x1 - x0) * (y1 - y0) < width * height * 0.002) return null
  const sx = img.naturalWidth / width
  const sy = img.naturalHeight / height
  const faceW = (x1 - x0) * sx
  const faceH = (y1 - y0) * sy
  const size = Math.max(faceH, faceW * 1.15) * 1.55
  const zoom = Math.min(img.naturalWidth, img.naturalHeight) / size
  const cx = ((x0 + x1) / 2) * sx
  const cy = ((y0 + y1) / 2) * sy + size * 0.04
  return clampCrop(img.naturalWidth, img.naturalHeight, { cx: cx / img.naturalWidth, cy: cy / img.naturalHeight, zoom })
}

/** Zoom in on `crop` until the background fits in the plates available for its colours. */
export function fitBackground(
  img: HTMLImageElement,
  mask: HTMLCanvasElement,
  crop: Crop,
  settings: MosaicSettings,
  inventory: Inventory,
): Crop {
  const color = PALETTE.findIndex((c) => c.id === settings.background)
  if (color < 0) return crop
  let current = crop
  for (let k = 0; k < 20; k++) {
    const fixed = backgroundCells(cropToLab(img, current, mask), settings)
    const used = new Array<number>(inventory.limits.length).fill(0)
    if (fixed) for (const c of fixed) if (c >= 0) used[c]++
    if (used.every((n, c) => n <= inventory.limits[c]) || current.zoom >= 8) break
    current = clampCrop(img.naturalWidth, img.naturalHeight, { ...current, zoom: current.zoom * 1.06 })
  }
  return current
}

/** Draw the mosaic; with `studs` each plate gets a lit stud so it reads like the real build. */
export function drawMosaic(canvas: HTMLCanvasElement, indices: Uint8Array, cell: number, studs: boolean) {
  const size = Math.round(Math.sqrt(indices.length))
  const dpr = window.devicePixelRatio || 1
  const px = size * cell
  canvas.width = Math.round(px * dpr)
  canvas.height = Math.round(px * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  for (let i = 0; i < indices.length; i++) {
    const x = (i % size) * cell
    const y = Math.floor(i / size) * cell
    ctx.fillStyle = PALETTE[indices[i]].hex
    ctx.fillRect(x, y, cell, cell)
    if (!studs || cell < 5) continue
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1)
    const r = cell * 0.3
    const c = cell / 2
    ctx.beginPath()
    ctx.arc(x + c + cell * 0.04, y + c + cell * 0.06, r, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(0,0,0,0.22)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + c, y + c, r, 0, Math.PI * 2)
    ctx.fillStyle = PALETTE[indices[i]].hex
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + c, y + c, r, Math.PI * 0.9, Math.PI * 1.6)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.stroke()
  }
}

/** Shrink big photos before keeping/uploading them: the mosaic only needs ~400px of the face. */
export async function normalizeUpload(file: File, maxSide = 2048): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))), 'image/jpeg', 0.92),
  )
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load the image'))
    img.src = url
  })
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = filename
  a.click()
}

export function encodeIndices(indices: Uint8Array): string {
  return Array.from(indices).join('')
}

export function decodeIndices(s: string): Uint8Array {
  return Uint8Array.from(s, (ch) => Number(ch))
}
