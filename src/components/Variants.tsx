import { useMemo } from 'react'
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
    <div className="variants">
      {results.map(({ preset, settings, result }) => (
        <button key={preset.id} className="variant" onClick={() => onPick(settings)} >
          <MosaicCanvas indices={result.indices} cell={3} studs={false} />
          <span>{t(`preset.${preset.id}`)}</span>
        </button>
      ))}
    </div>
  )
}
