import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { useI18n } from '../i18n/context.ts'
import { PALETTE, type Inventory } from '../lib/palette.ts'
import { Swatch } from './Swatch.tsx'

interface Props {
  counts: number[]
  inventory?: Inventory
  onInventoryChange?: (inventory: Inventory) => void
}

/** Plates used per colour against what the set has; editable when onInventoryChange is given. */
export function PartsList({ counts, inventory, onInventoryChange }: Props) {
  const { t, colorName, colorSymbol } = useI18n()
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('parts.color')}</TableHead>
          <TableHead className="text-right">{t('parts.used')}</TableHead>
          {inventory && <TableHead className="text-right">{t('parts.available')}</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {PALETTE.map((c, i) => {
          const over = inventory && counts[i] > inventory.limits[i]
          return (
            <TableRow key={c.id} className={cn(over && 'bg-destructive/10 hover:bg-destructive/15')}>
              <TableCell>
                <span className="flex items-center gap-2">
                  <Swatch index={i} symbol={colorSymbol(i)} />
                  {colorName(i)}
                </span>
              </TableCell>
              <TableCell className={cn('text-right tabular-nums', over && 'font-semibold text-destructive')}>
                {counts[i]}
              </TableCell>
              {inventory && (
                <TableCell className="text-right tabular-nums">
                  {onInventoryChange ? (
                    <Input
                      type="number"
                      min={0}
                      max={9999}
                      className="ml-auto h-7 w-20 text-right tabular-nums"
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
                </TableCell>
              )}
            </TableRow>
          )
        })}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell>{t('parts.total')}</TableCell>
          <TableCell className="text-right tabular-nums">{counts.reduce((s, c) => s + c, 0)}</TableCell>
          {inventory && (
            <TableCell className="text-right tabular-nums">{inventory.limits.reduce((s, c) => s + c, 0)}</TableCell>
          )}
        </TableRow>
      </TableFooter>
    </Table>
  )
}
