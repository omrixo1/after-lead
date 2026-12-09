import { useEffect, useId, type ReactNode } from 'react'

import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { shopifyFont, SIDEBAR_RAIL_WIDTH } from '@/components/layout/shell-frame'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/**
 * Esc on the drawer content must close it (Tooltip on « Replier la barre » would
 * otherwise swallow the key). AppShell restores focus to the hamburger / brand toggle.
 */
export function handleNavDrawerEscape(
  e: { preventDefault: () => void },
  onOpenChange: (open: boolean) => void,
) {
  e.preventDefault()
  onOpenChange(false)
}

/**
 * Full sidebar as an overlay drawer (tablet + phone).
 * Sheet already: Esc, focus trap, body scroll lock, RTL side flip, swipe-to-close.
 */
export function NavDrawer({
  open,
  onOpenChange,
  widthClass,
  children,
  titleId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** e.g. `w-[220px]` tablet, `w-[min(280px,85vw)]` phone */
  widthClass: string
  children: ReactNode
  titleId?: string
}) {
  const { t } = useI18n()
  const autoId = useId()
  const labelId = titleId ?? autoId

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        showCloseButton={false}
        aria-labelledby={labelId}
        id="app-nav-drawer"
        overlayClassName="bg-black/40 supports-backdrop-filter:backdrop-blur-none"
        onEscapeKeyDown={(e) => {
          handleNavDrawerEscape(e, onOpenChange)
        }}
        className={cn(
          'nav-drawer-sheet gap-0 border-0 bg-sidebar p-0 text-nav font-[450] tracking-[-0.13px] text-sidebar-foreground shadow-2xl sm:max-w-none',
          'px-[8px] pb-[8px] pt-[8px]',
          widthClass,
        )}
        style={
          {
            ...shopifyFont,
            ['--nav-drawer-rail' as string]: `${SIDEBAR_RAIL_WIDTH}px`,
          } as React.CSSProperties
        }
      >
        <SheetTitle id={labelId} className="sr-only">
          {t('nav.app')}
        </SheetTitle>
        <div className="flex h-full min-h-0 flex-col">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
