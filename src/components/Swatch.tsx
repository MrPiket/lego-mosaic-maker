import { cn } from '@/lib/utils'
import { PALETTE } from '../lib/palette.ts'

/** A plate colour with its instruction letter, like the squares on the printed grid. */
export function Swatch({ index, symbol, className }: { index: number; symbol?: string; className?: string }) {
  const color = PALETTE[index]
  return (
    <span
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold shadow-sm ring-1 ring-black/10 ring-inset',
        className,
      )}
      style={{ background: color.hex, color: color.ink }}
    >
      {symbol}
    </span>
  )
}
