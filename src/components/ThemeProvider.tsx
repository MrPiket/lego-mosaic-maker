import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { applyTheme, resolveTheme, storedTheme, THEME_KEY, ThemeContext, type Theme } from '@/lib/theme.ts'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(storedTheme)
  const [resolved, setResolved] = useState(() => resolveTheme(theme))

  useEffect(() => {
    const update = () => {
      applyTheme(theme)
      setResolved(resolveTheme(theme))
    }
    update()
    if (theme !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      // The choice just won't be remembered.
    }
  }, [])

  const value = useMemo(() => ({ theme, resolved, setTheme }), [theme, resolved, setTheme])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
