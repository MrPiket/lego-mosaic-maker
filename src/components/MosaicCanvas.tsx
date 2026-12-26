import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { cn } from '@/lib/utils'
import { drawMosaic } from '../lib/browser.ts'

interface Props {
  indices: Uint8Array
  cell: number
  studs?: boolean
  className?: string
  onClick?: () => void
}

export const MosaicCanvas = forwardRef<HTMLCanvasElement | null, Props>(function MosaicCanvas(
  { indices, cell, studs = true, className, onClick },
  ref,
) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useImperativeHandle(ref, () => canvas.current!, [])

  useEffect(() => {
    if (canvas.current) drawMosaic(canvas.current, indices, cell, studs)
  }, [indices, cell, studs])

  return <canvas ref={canvas} className={cn('mosaic-canvas', className)} onClick={onClick} />
})
