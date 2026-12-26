import { useI18n } from '../i18n/context.ts'
import { PALETTE, type Inventory } from '../lib/palette.ts'

interface Props {
  counts: number[]
  inventory?: Inventory
  onInventoryChange?: (inventory: Inventory) => void
}

/** Plates used per colour against what the set has; editable when onInventoryChange is given. */
export function PartsList({ counts, inventory, onInventoryChange }: Props) {
  const { t, colorName, colorSymbol } = useI18n()
  return (
    <table className="parts">
      <thead>
        <tr>
          <th>{t('parts.color')}</th>
          <th>{t('parts.used')}</th>
          {inventory && <th>{t('parts.available')}</th>}
        </tr>
      </thead>
      <tbody>
        {PALETTE.map((c, i) => {
          const over = inventory && counts[i] > inventory.limits[i]
          return (
            <tr key={c.id} className={over ? 'over' : undefined}>
              <td>
                <span className="swatch" style={{ background: c.hex, color: c.ink }}>
                  {colorSymbol(i)}
                </span>
                {colorName(i)}
              </td>
              <td className="num">{counts[i]}</td>
              {inventory && (
                <td className="num">
                  {onInventoryChange ? (
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={inventory.limits[i]}
                      onChange={(e) => {
                        const limits = [...inventory.limits]
                        limits[i] = Math.max(0, Number(e.target.value) || 0)
                        onInventoryChange({ ...inventory, limits })
                      }}
                    />
                  ) : (
                    inventory.limits[i]
                  )}
                </td>
              )}
            </tr>
          )
        })}
        <tr className="total">
          <td>{t('parts.total')}</td>
          <td className="num">{counts.reduce((s, c) => s + c, 0)}</td>
          {inventory && <td className="num">{inventory.limits.reduce((s, c) => s + c, 0)}</td>}
        </tr>
      </tbody>
    </table>
  )
}
