import { createContext, useContext, type ReactNode } from 'react'

export interface ConfirmOptions {
  title: string
  description: ReactNode
  confirm: string
  cancel: string
  destructive?: boolean
}

export type Confirm = (options: ConfirmOptions) => Promise<boolean>

export const ConfirmContext = createContext<Confirm | null>(null)

/** Promise-based replacement for window.confirm, rendered as a shadcn alert dialog. */
export function useConfirm(): Confirm {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider')
  return ctx
}
