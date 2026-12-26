import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import type { LabImage } from '../lib/image.ts'
import { generateMosaic, PRESETS, withPreset, type MosaicSettings } from '../lib/mosaic.ts'
import type { Inventory } from '../lib/palette.ts'
import { useI18n } from '../i18n/context.ts'
import { MosaicCanvas } from './MosaicCanvas.tsx'

interface Props {
  lab: LabImage
  inventory: Inventory
  /** Current settings; presets keep its background choice. */
  base: MosaicSettings
  onPick: (settings: MosaicSettings) => void
}

const sameSettings = (a: MosaicSettings, b: MosaicSettings) => JSON.stringify(a) === JSON.stringify(b)

/** Every preset rendered from the same crop, so the best look can be picked by eye. */
export function Variants({ lab, inventory, base, onPick }: Props) {
  const { t } = useI18n()
  const results = useMemo(
    () =>
      PRESETS.map((preset) => {
        const settings = withPreset(preset, base)
        return { preset, settings, result: generateMosaic(lab, settings, inventory) }
      }),
    [lab, inventory, base],
  )
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
      {results.map(({ preset, settings, result }) => {
        const selected = sameSettings(settings, base)
        return (
          <button
            key={preset.id}
            onClick={() => onPick(settings)}
            className={cn(
              'group flex flex-col gap-2 rounded-lg p-1.5 text-left ring-1 ring-foreground/10 transition-all hover:-translate-y-0.5 hover:shadow-md hover:ring-primary',
              selected && 'bg-accent ring-2 ring-primary',
            )}
          >
            <MosaicCanvas indices={result.indices} cell={3} studs={false} className="rounded-md" />
            <span className="px-1 pb-0.5 text-xs font-medium">{t(`preset.${preset.id}`)}</span>
          </button>
        )
      })}
    </div>
  )
}
