import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { IntegrationPlatformRow } from '@/components/integrations/integration-platform-row'
import { Input } from '@/components/ui/input'
import {
  groupPlatformsByCategory,
  INTEGRATION_PLATFORM_CARDS,
} from '@/lib/integrations-platforms'
import { academyCard } from '@/lib/academy-ui'
import {
  settingsCardHeaderClass,
  settingsCardHeaderTextClass,
  settingsInputClass,
} from '@/pages/settings/settings-shared'
import { cn } from '@/lib/utils'

function normalizeSearchQuery(value: string) {
  return value.trim().toLowerCase()
}

export function IntegrationsPage() {
  const [search, setSearch] = useState('')

  const sections = useMemo(() => {
    const query = normalizeSearchQuery(search)
    const filtered = query
      ? INTEGRATION_PLATFORM_CARDS.filter(
          (platform) =>
            platform.name.toLowerCase().includes(query) ||
            platform.description.toLowerCase().includes(query) ||
            platform.id.toLowerCase().includes(query),
        )
      : INTEGRATION_PLATFORM_CARDS
    return groupPlatformsByCategory(filtered)
  }, [search])

  return (
    <div className="w-full space-y-4">
      <article
        className={cn(
          academyCard,
          'mx-auto w-full max-w-6xl overflow-hidden',
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-reduce:animate-none',
        )}
      >
        <header
          className={cn(
            settingsCardHeaderClass,
            'space-y-4 border-b border-[#E5E7EB]/80 bg-gradient-to-br from-[#FAFAFA] via-white to-[#F5F3FF]/40 dark:border-border/60 dark:from-muted/20 dark:via-card dark:to-violet-950/10',
          )}
        >
          <p className={settingsCardHeaderTextClass}>
            Connectez vos canaux commerciaux et services tiers à l&apos;ERP. Choisissez une
            application pour la configurer.
          </p>
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF] dark:text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une application…"
              className={cn(
                settingsInputClass,
                'h-10 border-[#E5E7EB]/80 bg-white pl-9 shadow-sm dark:border-border dark:bg-background/80',
              )}
              aria-label="Rechercher une application"
              autoComplete="off"
            />
          </div>
        </header>

        <div className="space-y-8 p-5 sm:p-6">
          {sections.length === 0 ? (
            <p className="px-2 py-10 text-center text-sm text-[#6B7280] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 motion-reduce:animate-none dark:text-muted-foreground">
              Aucune application ne correspond à votre recherche.
            </p>
          ) : (
            sections.map(({ category, platforms }, sectionIndex) => (
              <section
                  key={category.id}
                  aria-labelledby={`integration-category-${category.id}`}
                  className={cn(
                    'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 motion-reduce:animate-none',
                    sectionIndex > 0 && 'border-t border-[#E5E7EB]/70 pt-8 dark:border-border/50',
                  )}
                  style={{ animationDelay: `${sectionIndex * 60}ms` }}
                >
                  <div className="mb-3 sm:mb-4">
                    <h2
                      id={`integration-category-${category.id}`}
                      className="text-sm font-semibold tracking-tight text-[#1F2937] sm:text-base dark:text-foreground"
                    >
                      {category.title}
                    </h2>
                  </div>

                  <ul className="grid gap-3 sm:grid-cols-2">
                    {platforms.map((platform, index) => (
                      <li
                        key={platform.id}
                        className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200 motion-reduce:animate-none"
                        style={{
                          animationDelay: `${sectionIndex * 60 + Math.min(index, 4) * 40}ms`,
                        }}
                      >
                        <IntegrationPlatformRow platform={platform} variant="card" />
                      </li>
                    ))}
                  </ul>
                </section>
            ))
          )}
        </div>
      </article>
    </div>
  )
}
