import { useLocation } from 'react-router-dom'

import { AlertPillsTopbar } from '@/components/alerts/AlertPillsTopbar'
import { AskAiTopbarButton } from '@/components/ask-ai/ask-ai-panel'
import { shopifyFont } from '@/components/layout/shell-frame'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ShellLocation } from '@/components/layout/shell-location'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { GlobalScanner } from '@/components/scan/GlobalScanner'
import { WarehouseSwitcher } from '@/components/wms/WarehouseSwitcher'
import { useStoreScope } from '@/lib/use-store-scope'

export function ShellTopbar() {
  const { pathname } = useLocation()
  const { boutique } = useStoreScope()
  const onWms = pathname.startsWith('/app/wms')
  const accent = boutique?.color || null

  return (
    <header
      className="relative z-40 flex h-12 shrink-0 items-center gap-3 border-b border-surface-border-subtle bg-surface-1 px-4 max-md:hidden"
      style={shopifyFont}
    >
      {accent ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5"
          style={{ backgroundColor: accent }}
        />
      ) : null}
      <div className="flex min-w-0 items-center gap-2">
        <ShellLocation />
        {onWms ? (
          <>
            <span className="h-4 w-px shrink-0 bg-neutral-200 dark:bg-white/10" aria-hidden />
            <WarehouseSwitcher />
          </>
        ) : null}
      </div>
      <div className="ms-auto flex items-center gap-1">
        <AskAiTopbarButton />
        <AlertPillsTopbar />
        <GlobalScanner />
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
  )
}
