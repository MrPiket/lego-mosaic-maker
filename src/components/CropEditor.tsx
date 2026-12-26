import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n/context.ts'
import { clampCrop, cropRect, type Crop } from '../lib/browser.ts'

interface Props {
  img: HTMLImageElement
  crop: Crop
  onChange: (crop: Crop) => void
}

const BOX = 360

/** Whole photo with the square that becomes the mosaic. Drag to move it, wheel or slider to zoom. */
export function CropEditor({ img, crop, onChange }: Props) {
  const { t } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null)
  const w = img.naturalWidth
  const h = img.naturalHeight
  const scale = BOX / Math.max(w, h)
  const cw = Math.round(w * scale)
  const ch = Math.round(h * scale)

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const dpr = window.devicePixelRatio || 1
    el.width = cw * dpr
    el.height = ch * dpr
    const ctx = el.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.drawImage(img, 0, 0, cw, ch)
    const r = cropRect(w, h, crop)
    const rx = r.x * scale
    const ry = r.y * scale
    const rs = r.size * scale
    ctx.fillStyle = 'rgba(0,0,0,0.55)'
    ctx.beginPath()
    ctx.rect(0, 0, cw, ch)
    ctx.rect(rx, ry, rs, rs)
    ctx.fill('evenodd')
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.strokeRect(rx, ry, rs, rs)
    // Thirds mark where the 16x16 sections of the baseplate fall.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = 1
    for (let k = 1; k < 3; k++) {
      ctx.beginPath()
      ctx.moveTo(rx + (rs * k) / 3, ry)
      ctx.lineTo(rx + (rs * k) / 3, ry + rs)
      ctx.moveTo(rx, ry + (rs * k) / 3)
      ctx.lineTo(rx + rs, ry + (rs * k) / 3)
      ctx.stroke()
    }
  }, [img, crop, w, h, cw, ch, scale])

  const update = (next: Crop) => onChange(clampCrop(w, h, next))

  // Native listener: React's onWheel is passive, so it cannot stop the page from scrolling.
  const latest = useRef({ crop, update })
  useEffect(() => {
    latest.current = { crop, update }
  })
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const { crop, update } = latest.current
      update({ ...crop, zoom: crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return (
    <div className="crop-editor">
      <canvas
        ref={canvas}
        style={{ width: cw, height: ch }}
        className="crop-canvas"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, crop }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          update({
            ...d.crop,
            cx: d.crop.cx + (e.clientX - d.x) / cw,
            cy: d.crop.cy + (e.clientY - d.y) / ch,
          })
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <label className="field">
        <span>{t('crop.zoom')}</span>
        <input
          type="range"
          min={1}
          max={8}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => update({ ...crop, zoom: Number(e.target.value) })}
        />
      </label>
      <p className="hint">{t('crop.hint')}</p>
    </div>
  )
}
