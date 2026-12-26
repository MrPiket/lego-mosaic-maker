import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ConfirmProvider } from './components/ConfirmProvider.tsx'
import { ThemeProvider } from './components/ThemeProvider.tsx'
import { Toaster } from './components/ui/sonner.tsx'
import { TooltipProvider } from './components/ui/tooltip.tsx'
import { I18nProvider } from './i18n/I18nProvider.tsx'
import { applyTheme, storedTheme } from './lib/theme.ts'

// Before the first paint, so a dark-mode visit never flashes white.
applyTheme(storedTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <TooltipProvider delayDuration={300}>
          <ConfirmProvider>
            <App />
            <Toaster position="bottom-center" />
          </ConfirmProvider>
        </TooltipProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
)
