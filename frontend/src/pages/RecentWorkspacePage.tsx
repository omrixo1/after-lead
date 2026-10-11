import { ArrowUpRight, Sparkles } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { AskAiDotBackground } from '@/components/ask-ai/ask-ai-dot-background'
import { Button } from '@/components/ui/button'
import {
  allNavItems,
  getAllowedNavSections,
  getFirstAllowedHref,
  type NavItem,
} from '@/config/navigation'
import { brandNavIconClass } from '@/components/layout/sidebar-nav-link'
import { academyNavIconClass, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { loadRecentTabStack, persistBlankWorkspaceSession, type LayoutTab } from '@/lib/layout-tabs'
import { cn } from '@/lib/utils'

function WorkspaceLaunchpad({
  items,
  primaryHref,
  primaryTitle,
  resumeTab,
  onNavigate,
}: {
  items: NavItem[]
  primaryHref: string
  primaryTitle: string
  resumeTab: LayoutTab | null
  onNavigate: () => void
}) {
  const shortcuts = items.slice(0, 9)
  return (
    <div
      className="relative z-10 flex min-h-0 min-w-0 w-full flex-1 basis-0 flex-col items-center justify-center overflow-x-hidden overflow-y-auto px-4 py-12 sm:px-6 md:px-8"
      aria-label="Espace de travail vide"
    >
      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        <div
          className={cn(
            'mb-5 inline-flex items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--brand-orange)_35%,transparent)] bg-white/90 px-3 py-1 text-xs font-semibold text-[var(--brand-orange)] shadow-sm backdrop-blur-sm dark:border-[var(--brand-orange)]/30 dark:bg-card/80 dark:text-[var(--brand-orange-light)]',
          )}
        >
          <Sparkles className="size-3.5 shrink-0 text-[var(--brand-orange)]" aria-hidden />
          Espace prêt
        </div>
        <h2 className="text-balance text-xl font-semibold tracking-tight text-[#0F172A] dark:text-foreground sm:text-2xl">
          After Lead — on continue ?
        </h2>
        <p className="mt-2 max-w-md text-pretty text-xs leading-relaxed text-slate-600 dark:text-muted-foreground sm:text-sm">
          {resumeTab ? (
            <>
              Aucun onglet : un clic sur le bouton, ou le menu / le{' '}
              <span className="font-medium text-slate-800 dark:text-foreground">+</span>.
            </>
          ) : (
            <>
              Aucun onglet : menu latéral, <span className="font-medium text-slate-800 dark:text-foreground">+</span> ou
              raccourcis.
            </>
          )}
        </p>

        <div className="mt-6 flex w-full max-w-md flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Button
            asChild
            className={cn(
              'h-11 rounded-xl px-6 text-sm font-semibold shadow-md transition-[transform,box-shadow] hover:shadow-lg active:translate-y-px',
              academyPrimarySolidButtonClass,
            )}
          >
            <Link
              to={resumeTab?.href ?? primaryHref}
              onClick={onNavigate}
              className="inline-flex items-center gap-2"
            >
              {resumeTab ? `Reprendre : ${resumeTab.title}` : `Ouvrir ${primaryTitle}`}
              <ArrowUpRight className="size-4 opacity-90" aria-hidden />
            </Link>
          </Button>
          {resumeTab && resumeTab.href !== primaryHref ? (
            <Button
              asChild
              variant="outline"
              className="h-11 rounded-xl border-slate-200/90 bg-white/80 px-5 text-sm font-medium text-[#1F2937] shadow-sm hover:bg-white dark:border-border dark:bg-card/80 dark:text-foreground dark:hover:bg-card"
            >
              <Link to={primaryHref} onClick={onNavigate} className="inline-flex items-center gap-2">
                {primaryTitle}
                <ArrowUpRight className="size-4 opacity-70" aria-hidden />
              </Link>
            </Button>
          ) : null}
        </div>

        {shortcuts.length > 0 ? (
          <div className="mt-12 w-full">
            <p className="mb-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-muted-foreground">
              Accès rapides
            </p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {shortcuts.map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.href}>
                    <Link
                      to={item.href}
                      onClick={onNavigate}
                      className={cn(
                        'group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white/90 px-3.5 py-3 text-left text-sm font-medium text-[#1F2937] shadow-sm transition-[border-color,box-shadow,transform] hover:border-[color-mix(in_srgb,var(--brand-orange)_45%,transparent)] hover:shadow-md active:translate-y-px dark:border-border dark:bg-card/90 dark:text-foreground dark:hover:border-[var(--brand-orange)]/35',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-10 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50/90 text-slate-700 transition-colors group-hover:border-[color-mix(in_srgb,var(--brand-orange)_40%,transparent)] group-hover:bg-[color-mix(in_srgb,var(--brand-orange)_8%,white)] dark:border-border dark:bg-muted/50 dark:text-foreground dark:group-hover:border-[var(--brand-orange)]/40 dark:group-hover:bg-[color-mix(in_srgb,var(--brand-orange)_14%,var(--brand-black))]',
                        )}
                      >
                        <Icon
                          className={
                            item.brandIcon
                              ? brandNavIconClass('md')
                              : cn('size-[18px] stroke-[1.75]', academyNavIconClass)
                          }
                          aria-hidden
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.title}</span>
                      <ArrowUpRight
                        className="size-4 shrink-0 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 dark:text-muted-foreground"
                        aria-hidden
                      />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Route dédiée `/recent` : écran sans onglets (non listé dans la navigation). */
export function RecentWorkspacePage() {
  const shellRef = useRef<HTMLDivElement>(null)
  const { user } = useAuth()
  const allowedNavItems = useMemo(
    () =>
      getAllowedNavSections(user?.moduleAccess, Boolean(user?.isSuperAdmin)).flatMap(
        (section) => section.items,
      ),
    [user?.isSuperAdmin, user?.moduleAccess],
  )
  const firstAllowedHref = getFirstAllowedHref(user?.moduleAccess, Boolean(user?.isSuperAdmin))
  const primaryTitle =
    allowedNavItems.find((i) => i.href === firstAllowedHref)?.title ?? 'Tableau de bord'

  const resumeTabFromRecents = useMemo((): LayoutTab | null => {
    const allowed = new Set(allowedNavItems.map((item) => item.href))
    for (const raw of loadRecentTabStack()) {
      if (!allowed.has(raw.href)) continue
      const nav = allNavItems.find((n) => n.href === raw.href)
      return { href: raw.href, title: nav?.title ?? raw.title }
    }
    return null
  }, [allowedNavItems])

  function onNavigate() {
    persistBlankWorkspaceSession(false)
  }

  return (
    <div ref={shellRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <AskAiDotBackground containerRef={shellRef} />
      <WorkspaceLaunchpad
        items={allowedNavItems}
        primaryHref={firstAllowedHref}
        primaryTitle={primaryTitle}
        resumeTab={resumeTabFromRecents}
        onNavigate={onNavigate}
      />
    </div>
  )
}
