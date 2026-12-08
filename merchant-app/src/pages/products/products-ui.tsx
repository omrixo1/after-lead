import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Portal targets for the catalogue workspace title row (CatalogWorkspacePage). */
export const CatalogHeaderCountSlot = createContext<HTMLElement | null>(null)
export const CatalogHeaderActionsSlot = createContext<HTMLElement | null>(null)

export function CatalogHeaderCount({ children }: { children: ReactNode }) {
  const slot = useContext(CatalogHeaderCountSlot)
  if (slot) return createPortal(children, slot)
  return <>{children}</>
}

export function CatalogHeaderActions({
  children,
  fallbackClassName,
}: {
  children: ReactNode
  fallbackClassName?: string
}) {
  const slot = useContext(CatalogHeaderActionsSlot)
  if (slot) return createPortal(children, slot)
  return <div className={fallbackClassName}>{children}</div>
}

/** Boutons alignés sur OrdersRichPage — même hauteur, radius, typo. */
export const btnSecondary =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-body-md text-neutral-700 hover:bg-neutral-50 disabled:pointer-events-none disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.08]'

export const btnGhostIcon =
  'inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-200/70 disabled:pointer-events-none disabled:opacity-50 dark:text-neutral-400 dark:hover:bg-neutral-800'

export const filterSelect =
  'h-9 max-w-[180px] shrink-0 rounded-lg border border-neutral-200 bg-white px-2.5 text-body-sm text-neutral-800 outline-none hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100 dark:hover:bg-white/[0.08]'

export const searchField =
  'flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-neutral-200 bg-[#fafafa] px-2.5 focus-within:border-neutral-300 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-white/[0.06]'
