import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { PALETTE, shortages } from '../lib/palette.ts'
import { I18nContext, type I18n, type Params } from './context.ts'
import { LANGS, MESSAGES, type Lang, type MessageKey } from './messages.ts'

const STORAGE_KEY = 'lego-mosaic.lang'
const LOCALES: Record<Lang, string> = { en: 'en-GB', es: 'es-ES' }

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && (LANGS as string[]).includes(stored)) return stored as Lang
  } catch {
    // Storage unavailable: fall back to the browser language.
  }
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // The choice just won't be remembered.
    }
  }, [])

  const value = useMemo<I18n>(() => {
    const messages = MESSAGES[lang]
    const t = (key: MessageKey, params?: Params) =>
      messages[key].replace(/\{(\w+)\}/g, (match, name: string) => (params && name in params ? String(params[name]) : match))
    const colorName = (index: number) => t(`color.${PALETTE[index].id}`)
    const colorSymbol = (index: number) => t(`symbol.${PALETTE[index].id}`)
    return {
      lang,
      setLang,
      t,
      locale: LOCALES[lang],
      colorName,
      colorSymbol,
      confirmShortage: (counts, inventory, action) => {
        const missing = shortages(counts, inventory)
        if (!missing.length) return true
        const lines = missing.map((s) =>
          t('confirm.shortageLine', { color: colorName(s.color), missing: s.missing, used: s.used, available: s.available }),
        )
        const question = t(action === 'save' ? 'confirm.saveAnyway' : 'confirm.printAnyway')
        return confirm(`${t('confirm.shortage')}\n\n${lines.join('\n')}\n\n${question}`)
      },
    }
  }, [lang, setLang])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = `${MESSAGES[lang]['app.title']} 40179`
  }, [lang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
