import {
  Briefcase,
  ChevronRight,
  CodeXml,
  Palette,
  Shield,
  Store,
  Truck,
  UserRound,
} from 'lucide-react'
import { lazy, startTransition, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { INTEGRATIONS_SHOPIFY_PATH } from '@/lib/integrations-platforms'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

import { SettingsTabSkeleton } from './settings/settings-shared'
import {
  GENERAL_SETTINGS_SECTIONS,
  SETTINGS_SECTION_ID_BY_SLUG,
  SETTINGS_SECTION_SLUG_BY_ID,
  type SettingsPageProps,
  type SettingsSection,
} from './settings/settings-types'

const SettingsGeneralTab = lazy(() =>
  import('./settings/SettingsGeneralTab').then((m) => ({ default: m.SettingsGeneralTab })),
)
const SettingsFulfillmentTab = lazy(() =>
  import('./settings/SettingsFulfillmentTab').then((m) => ({ default: m.SettingsFulfillmentTab })),
)
const SettingsIntegrationsTab = lazy(() =>
  import('./settings/SettingsIntegrationsTab').then((m) => ({ default: m.SettingsIntegrationsTab })),
)
const SettingsDeveloperTab = lazy(() =>
  import('./settings/SettingsDeveloperTab').then((m) => ({ default: m.SettingsDeveloperTab })),
)

export function SettingsPage(props: SettingsPageProps = {}) {
  const { singleSection } = props
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [activeSection, setActiveSection] = useState<SettingsSection>(() => {
    if (singleSection) return singleSection
    const slug = searchParams.get('section')
    return (slug && SETTINGS_SECTION_ID_BY_SLUG[slug]) || 'profile'
  })

  useEffect(() => {
    if (singleSection) return
    if (searchParams.get('section') === 'boutique') {
      const next = new URLSearchParams(searchParams)
      next.delete('section')
      const qs = next.toString()
      navigate(`${INTEGRATIONS_SHOPIFY_PATH}${qs ? `?${qs}` : ''}`, { replace: true })
      return
    }
    if (searchParams.get('section') === 'notifications') {
      const next = new URLSearchParams(searchParams)
      next.set('section', 'profil')
      setSearchParams(next, { replace: true })
      return
    }
    const legacySecurity = searchParams.get('section')
    if (legacySecurity === 'mot-de-passe' || legacySecurity === 'sessions') {
      const next = new URLSearchParams(searchParams)
      next.set('section', 'securite')
      setSearchParams(next, { replace: true })
    }
  }, [singleSection, searchParams, navigate, setSearchParams])

  useEffect(() => {
    if (searchParams.get('connected') === 'true' || searchParams.get('oauth_error')) {
      setActiveSection((prev) => (prev === 'integrations' ? prev : 'integrations'))
    }
  }, [searchParams])

  useEffect(() => {
    if (singleSection) return
    if (searchParams.get('connected') === 'true' || searchParams.get('oauth_error')) {
      return
    }
    const sectionSlug = searchParams.get('section')
    const sectionFromQuery = sectionSlug ? SETTINGS_SECTION_ID_BY_SLUG[sectionSlug] : null

    if (sectionFromQuery) {
      setActiveSection((prev) => (prev === sectionFromQuery ? prev : sectionFromQuery))
      return
    }

    const next = new URLSearchParams(searchParams)
    next.set('section', SETTINGS_SECTION_SLUG_BY_ID[activeSection])
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, activeSection, singleSection])

  const navigateToSection = useCallback(
    (section: SettingsSection) => {
      if (singleSection) {
        if (section === singleSection) return
        navigate(`/settings?section=${SETTINGS_SECTION_SLUG_BY_ID[section]}`)
        return
      }
      startTransition(() => {
        setActiveSection(section)
        const next = new URLSearchParams(searchParams)
        next.set('section', SETTINGS_SECTION_SLUG_BY_ID[section])
        setSearchParams(next, { replace: true })
      })
    },
    [searchParams, setSearchParams, singleSection, navigate],
  )

  const menuItems: Array<{ id: SettingsSection; label: string; icon: ReactNode }> = [
    { id: 'profile', label: 'Profil', icon: <UserRound className="size-4" aria-hidden /> },
    { id: 'security', label: 'Sécurité', icon: <Shield className="size-4" aria-hidden /> },
    { id: 'integrations', label: 'Boutique', icon: <Store className="size-4" aria-hidden /> },
    { id: 'fulfillment', label: 'Fulfillment', icon: <Truck className="size-4" aria-hidden /> },
    { id: 'hr_remuneration', label: 'RH & Rémunération', icon: <Briefcase className="size-4" aria-hidden /> },
    { id: 'appearance', label: 'Apparence & langue', icon: <Palette className="size-4" aria-hidden /> },
    { id: 'developer', label: 'Developpeurs', icon: <CodeXml className="size-4" aria-hidden /> },
  ]

  const isGeneralSection = (GENERAL_SETTINGS_SECTIONS as readonly string[]).includes(activeSection)

  return (
    <div className="space-y-5 pb-6">
      <div className={cn('grid grid-cols-1 gap-4 lg:items-start', !singleSection && 'lg:grid-cols-12')}>
        {!singleSection ? (
          <aside className="space-y-6 lg:hidden">
            <article className={cn(academyCard, 'p-3')}>
              <nav className="space-y-1">
                {menuItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToSection(item.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                      activeSection === item.id
                        ? 'bg-[#1F2937]/10 font-medium text-[#1F2937] dark:bg-primary/15 dark:text-foreground'
                        : 'text-[#4B5563] hover:bg-[#F3F4F6] dark:text-muted-foreground dark:hover:bg-muted/60',
                    )}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    <ChevronRight className="ml-auto size-3.5 opacity-70" aria-hidden />
                  </button>
                ))}
              </nav>
            </article>
          </aside>
        ) : null}

        <div className={cn('space-y-4', !singleSection && 'lg:col-span-12')}>
          <Suspense fallback={<SettingsTabSkeleton />}>
            {activeSection === 'fulfillment' || activeSection === 'hr_remuneration' ? (
              <SettingsFulfillmentTab
                activeSection={activeSection}
                singleSection={singleSection}
                onNavigateSection={navigateToSection}
              />
            ) : null}
            {activeSection === 'integrations' ? (
              <SettingsIntegrationsTab
                singleSection={singleSection}
                onNavigateSection={navigateToSection}
              />
            ) : null}
            {activeSection === 'developer' ? <SettingsDeveloperTab /> : null}
            {isGeneralSection ? (
              <SettingsGeneralTab
                activeSection={activeSection as (typeof GENERAL_SETTINGS_SECTIONS)[number]}
                singleSection={singleSection}
              />
            ) : null}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
