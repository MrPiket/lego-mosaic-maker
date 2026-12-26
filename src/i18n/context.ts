import { createContext, useContext } from 'react'
import type { ConfirmOptions } from '../lib/confirm.ts'
import type { Inventory } from '../lib/palette.ts'
import type { Lang, MessageKey } from './messages.ts'

export type Params = Record<string, string | number>

export interface I18n {
  lang: Lang
  setLang: (lang: Lang) => void
  t: (key: MessageKey, params?: Params) => string
  /** Locale for dates and numbers. */
  locale: string
  colorName: (index: number) => string
  colorSymbol: (index: number) => string
  /** Dialog asking before saving/printing a mosaic that needs more plates than available; null when it fits. */
  shortageDialog: (counts: number[], inventory: Inventory, action: 'save' | 'print') => ConfirmOptions | null
}

export const I18nContext = createContext<I18n | null>(null)

export function useI18n(): I18n {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
