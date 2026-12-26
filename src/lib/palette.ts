import { hexToLab, type Lab } from './color.ts'

/** LEGO 40179 "Mosaic Maker": one 48x48 baseplate and 900 1x1 plates of each colour. */
export const GRID = 48
export const SECTION = 16
export const SECTIONS_PER_SIDE = GRID / SECTION
export const DEFAULT_LIMIT = 900

export type ColorId = 'black' | 'darkGray' | 'lightGray' | 'yellow' | 'white'

/** Display names and grid letters are translated: see `color.*` and `symbol.*` in src/i18n. */
export interface LegoColor {
  id: ColorId
  hex: string
  /** Text colour that reads well on top of `hex`. */
  ink: string
  lab: Lab
}

function color(id: ColorId, hex: string, ink: string): LegoColor {
  return { id, hex, ink, lab: hexToLab(hex) }
}

// Hex values from Rebrickable's colour table, which match the real plastic closely.
export const PALETTE: LegoColor[] = [
  color('black', '#1B2A34', '#ffffff'),
  color('darkGray', '#6C6E68', '#ffffff'),
  color('lightGray', '#A0A5A9', '#1B2A34'),
  color('yellow', '#F2CD37', '#1B2A34'),
  color('white', '#F4F4F4', '#1B2A34'),
]

export const YELLOW_INDEX = PALETTE.findIndex((c) => c.id === 'yellow')

export interface Inventory {
  limits: number[]
  enabled: boolean[]
}

export interface Shortage {
  color: number
  missing: number
  used: number
  available: number
}

/** Colours the mosaic uses more of than the inventory has. */
export function shortages(counts: number[], inventory: Inventory): Shortage[] {
  return PALETTE.flatMap((_, i) => {
    const missing = counts[i] - inventory.limits[i]
    return missing > 0 ? [{ color: i, missing, used: counts[i], available: inventory.limits[i] }] : []
  })
}

export const DEFAULT_INVENTORY: Inventory = {
  limits: PALETTE.map(() => DEFAULT_LIMIT),
  enabled: PALETTE.map(() => true),
}
