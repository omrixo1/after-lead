import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { IntegrationPlatformRow } from '@/components/integrations/integration-platform-row'
import { Input } from '@/components/ui/input'
import { INTEGRATION_PLATFORM_CARDS } from '@/lib/integrations-platforms'
import {
  settingsCardHeaderClass,
  settingsCardHeaderTextClass,
  settingsInputClass,
  settingsPanelWideClass,
} from '@/pages/settings/settings-shared'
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
    <div className="w-full space-y-4">
      <article
        className={cn(
          settingsPanelWideClass,
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300 motion-reduce:animate-none',
        )}
      >
        <header className={cn(settingsCardHeaderClass, 'space-y-3')}>
          <p className={settingsCardHeaderTextClass}>
            Connectez vos canaux commerciaux et services tiers à l&apos;ERP. Choisissez une application pour la
            configurer.
          </p>
          <div className="relative max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9CA3AF] dark:text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une application…"
              className={cn(settingsInputClass, 'bg-[#F9FAFB] pl-9 dark:bg-muted/30')}
              aria-label="Rechercher une application"
              autoComplete="off"
            />
          </div>
        </header>
        <ul className="grid gap-2 p-4 sm:grid-cols-2">
          {filteredPlatforms.length === 0 ? (
            <li className="col-span-full px-2 py-8 text-center text-sm text-[#6B7280] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 motion-reduce:animate-none dark:text-muted-foreground">
              Aucune application ne correspond à votre recherche.
            </li>
          ) : (
            filteredPlatforms.map((platform, index) => (
              <li
                key={platform.id}
                className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200 motion-reduce:animate-none"
                style={{ animationDelay: `${Math.min(index, 6) * 35}ms` }}
              >
                <IntegrationPlatformRow platform={platform} variant="card" />
              </li>
            ))
          )}
        </ul>
      </article>
    </div>
  )
}
