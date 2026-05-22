import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { IntegrationPlatformRow } from '@/components/integrations/integration-platform-row'
import { Input } from '@/components/ui/input'
import { INTEGRATION_PLATFORM_CARDS } from '@/lib/integrations-platforms'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

function normalizeSearchQuery(value: string) {
  return value.trim().toLowerCase()
}

export function IntegrationsPage() {
  const [search, setSearch] = useState('')

  const filteredPlatforms = useMemo(() => {
    const query = normalizeSearchQuery(search)
    if (!query) return INTEGRATION_PLATFORM_CARDS
    return INTEGRATION_PLATFORM_CARDS.filter(
      (platform) =>
        platform.name.toLowerCase().includes(query) ||
        platform.description.toLowerCase().includes(query) ||
        platform.id.toLowerCase().includes(query),
    )
  }, [search])

  return (
    <div className="w-full space-y-6">
      <article
        className={cn(
          academyCard,
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-reduce:animate-none',
        )}
      >
        <header className="space-y-4 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
          <p className="text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
            Connectez vos canaux commerciaux et services tiers à l&apos;ERP. Choisissez une application pour la
            configurer.
          </p>
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9CA3AF] dark:text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une application…"
              className="h-9 rounded-lg border-[#E5E7EB] bg-[#F9FAFB] pl-9 dark:border-border dark:bg-muted/30"
              aria-label="Rechercher une application"
              autoComplete="off"
            />
          </div>
        </header>
        <ul className="overflow-hidden">
          {filteredPlatforms.length === 0 ? (
            <li className="px-5 py-10 text-center text-sm text-[#6B7280] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 motion-reduce:animate-none dark:text-muted-foreground">
              Aucune application ne correspond à votre recherche.
            </li>
          ) : (
            filteredPlatforms.map((platform, index) => (
              <li
                key={platform.id}
                className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200 motion-reduce:animate-none"
                style={{ animationDelay: `${Math.min(index, 6) * 35}ms` }}
              >
                <IntegrationPlatformRow platform={platform} />
              </li>
            ))
          )}
        </ul>
      </article>
    </div>
  )
}
