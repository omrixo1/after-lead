import { IntegrationPlatformRow } from '@/components/integrations/integration-platform-row'
import { academyCard } from '@/lib/academy-ui'
import {
  groupPlatformsByCategory,
  INTEGRATION_PLATFORM_CARDS,
} from '@/lib/integrations-platforms'
import {
  settingsCardHeaderClass,
  settingsCardHeaderTextClass,
} from '@/pages/settings/settings-shared'
import { cn } from '@/lib/utils'

export function IntegrationsPage() {
  const sections = groupPlatformsByCategory(INTEGRATION_PLATFORM_CARDS)

  return (
    <div className="w-full space-y-4">
      <article className={cn(academyCard, 'mx-auto w-full max-w-6xl overflow-hidden')}>
        <header className={cn(settingsCardHeaderClass, 'space-y-2 border-b border-[#E5E7EB]/80')}>
          <h1 className="text-lg font-semibold tracking-tight text-[#1F2937] dark:text-foreground">
            Intégrations — bientôt disponible
          </h1>
          <p className={settingsCardHeaderTextClass}>
            La connexion des boutiques Shopify, WooCommerce et PrestaShop sera reconstruite.
            Meta et Shipper restent disponibles.
          </p>
        </header>
        <div className="space-y-8 p-5 sm:p-6">
          {sections.map(({ category, platforms }) => (
            <section key={category.id} aria-labelledby={`integration-category-${category.id}`}>
              <h2
                id={`integration-category-${category.id}`}
                className="mb-3 text-sm font-semibold tracking-tight text-[#1F2937] sm:text-base dark:text-foreground"
              >
                {category.title}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {platforms.map((platform) => (
                  <li key={platform.id}>
                    <IntegrationPlatformRow platform={platform} variant="card" />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </article>
    </div>
  )
}
