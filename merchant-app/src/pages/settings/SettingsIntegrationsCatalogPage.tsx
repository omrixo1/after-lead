import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Bell, BookOpen, Check, Search, Settings2, X } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button, IconButton } from '@/components/ui/button'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
 INTEGRATION_CATEGORIES,
 SHIPPING_SETTINGS_KEYS,
 connectedEntries,
 filterCatalog,
 groupByCategory,
 visibleCatalogEntries,
} from '@/lib/integrations'
import {
 useConnectionStatesQuery,
 useIntegrationsCatalogQuery,
} from '@/lib/integrations-queries'
import type { IntegrationCatalogEntry, IntegrationUiCategory } from '@/lib/integrations-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { IntegrationLogo, IntegrationStatusPill } from '@/pages/settings/integrations-ui'
import {
 SettingsPageHeader,
 SettingsReadonlyBanner,
 SettingsToast,
 useSettingsToast,
} from '@/pages/settings/settings-ui'

const NOTIFY_KEY = 'apps.notify'

const CATEGORY_LABEL: Record<IntegrationUiCategory, MessageKey> = {
 boutiques: 'settings.integrations.cat.boutiques',
 livraison: 'settings.integrations.cat.livraison',
 fulfillment: 'settings.integrations.cat.fulfillment',
 messagerie: 'settings.integrations.cat.messagerie',
 outils: 'settings.integrations.cat.outils',
}

function readNotified(): Record<string, boolean> {
 try {
 const raw = localStorage.getItem(NOTIFY_KEY)
 if (raw) return JSON.parse(raw) as Record<string, boolean>
 } catch {
 /* stockage indisponible */
 }
 return {}
}

export function SettingsIntegrationsCatalogPage() {
 const { t } = useI18n()
 const { token, user } = useAuth()
 const scope = useQueryScope()
 const navigate = useNavigate()
 const [searchParams, setSearchParams] = useSearchParams()
 const manage = canManageApps(user)
 const { toast, showSuccess, showError, dismiss } = useSettingsToast()
 const catalogQ = useIntegrationsCatalogQuery(token, scope)
 const statesQ = useConnectionStatesQuery(token, scope)
 const [query, setQuery] = useState('')
 const [guide, setGuide] = useState<IntegrationCatalogEntry | null>(null)
 const [notified, setNotified] = useState<Record<string, boolean>>(readNotified)

 const catParam = searchParams.get('cat')
 const category: IntegrationUiCategory | 'all' = INTEGRATION_CATEGORIES.includes(
 catParam as IntegrationUiCategory,
 )
 ? (catParam as IntegrationUiCategory)
 : 'all'

 useEffect(() => {
 if (catalogQ.error instanceof Error) showError(catalogQ.error.message)
 else if (statesQ.error instanceof Error) showError(statesQ.error.message)
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [catalogQ.error, statesQ.error])

 /** connectedCount from shared connection-states — never from a warm empty catalog alone. */
 const entries = useMemo(() => {
 const rows = catalogQ.data ?? []
 const states = statesQ.data
 if (!states) return rows
 return rows.map((entry) => ({
 ...entry,
 connectedCount: states[entry.key]?.count ?? 0,
 }))
 }, [catalogQ.data, statesQ.data])

 const loading = catalogQ.isLoading || statesQ.isLoading

 const visible = useMemo(() => visibleCatalogEntries(entries), [entries])
 const filtered = useMemo(
 () => filterCatalog(visible, { category, query }),
 [visible, category, query],
 )
 const connected = useMemo(() => connectedEntries(filtered), [filtered])
 const connectedKeys = useMemo(() => new Set(connected.map((e) => e.key)), [connected])
 const restGroups = useMemo(
 () => groupByCategory(filtered.filter((e) => !connectedKeys.has(e.key))),
 [filtered, connectedKeys],
 )
 const categoryChips = useMemo(() => {
 const present = new Set(visible.map((e) => e.uiCategory))
 return INTEGRATION_CATEGORIES.filter((cat) => present.has(cat))
 }, [visible])

 useEffect(() => {
 if (category !== 'all' && !categoryChips.includes(category)) {
 setSearchParams({}, { replace: true })
 }
 }, [category, categoryChips, setSearchParams])

 function notify(key: string) {
 const next = { ...notified, [key]: true }
 setNotified(next)
 try {
 localStorage.setItem(NOTIFY_KEY, JSON.stringify(next))
 } catch {
 /* stockage indisponible */
 }
 showSuccess(t('settings.integrations.notified'))
 }

 function renderCard(entry: IntegrationCatalogEntry) {
 const soon = Boolean(entry.comingSoon)
 const isConnected = entry.connectedCount > 0
 return (
 <div
 key={entry.key}
 className={cn(
 'flex h-full flex-col rounded-[20px] bg-surface shadow-card border-0 p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] bg-surface-0 dark:shadow-none',
 soon
 ? 'border-dashed border-default opacity-80 border-default'
 : 'border-default/90 border-default',
 )}
 >
 <div className="flex items-start justify-between gap-3">
 <IntegrationLogo
 provider={entry.key}
 displayName={entry.displayName}
 logo={entry.logo || undefined}
 soon={soon}
 />
 {soon ? (
 <span className="rounded-full bg-fill px-2 py-0.5 text-body-xs text-ink-secondary bg-surface-0 text-ink-disabled">
 {t('settings.integrations.soon')}
 </span>
 ) : isConnected ? (
 <span className="rounded-full bg-tone-success px-2 py-0.5 text-body-xs text-tone-success-fg bg-tone-success/10 text-tone-success">
 {t('settings.integrations.connectedBadge', { count: entry.connectedCount })}
 </span>
 ) : (
 <IntegrationStatusPill status="disconnected" label={t('settings.integrations.notConnectedBadge')} />
 )}
 </div>
 <div className="mt-4 min-w-0 flex-1">
 <h3 className="truncate text-heading-lg leading-5 tracking-tight text-ink text-ink-disabled">
 {entry.displayName}
 </h3>
 <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[18px] text-ink-secondary text-ink-disabled">
 {entry.description}
 </p>
 </div>
 <div className="mt-4 flex items-center gap-2 border-t border-subtle pt-3 border-default">
 <Button type="button" variant="ghost" size="sm" onClick={() => setGuide(entry)}>
 <BookOpen className="size-3.5" />
 {t('settings.integrations.guide')}
 </Button>
 <span className="flex-1" />
 {soon ? (
 <Button
 type="button"
 variant="ghost"
 size="sm"
 disabled={Boolean(notified[entry.key])}
 onClick={() => notify(entry.key)}
 className="text-ink-secondary"
 >
 <Bell className="size-3.5" />
 {notified[entry.key]
 ? t('settings.integrations.notified')
 : t('settings.integrations.notify')}
 </Button>
 ) : null}
 {!soon && isConnected && SHIPPING_SETTINGS_KEYS.has(entry.key) ? (
 <Button
 type="button"
 size="sm"
 variant="secondary"
 onClick={() => navigate(`/app/settings/livraison/${entry.key}`)}
 >
 <Settings2 className="size-3.5" />
 {t('settings.integrations.openSettings')}
 </Button>
 ) : null}
 {!soon && manage ? (
 <Button
 type="button"
 size="sm"
 variant={isConnected ? 'secondary' : 'primary'}
 onClick={() => navigate(`/app/settings/integrations/p/${entry.key}`)}
 >
 {isConnected
 ? t('settings.integrations.manage')
 : t('settings.integrations.connect')}
 </Button>
 ) : null}
 </div>
 </div>
 )
 }

 const guideCaps: Array<{ ok: boolean | undefined; key: MessageKey }> = guide
 ? [
 {
 ok: guide.capabilities?.catalog?.sync ?? guide.capabilities?.syncProducts,
 key: 'settings.integrations.cap.products',
 },
 {
 ok: guide.capabilities?.orders?.reconcile ?? guide.capabilities?.orders?.webhooks,
 key: 'settings.integrations.cap.orders',
 },
 { ok: guide.capabilities?.inventory?.write, key: 'settings.integrations.cap.inventory' },
 {
 ok: guide.capabilities?.fulfillment?.push ?? guide.capabilities?.pushFulfillment,
 key: 'settings.integrations.cap.fulfillment',
 },
 { ok: guide.capabilities?.webhooks, key: 'settings.integrations.cap.webhooks' },
 ]
 : []

 return (
 <div>
 <SettingsPageHeader
 title={t('settings.integrations.title')}
 description={t('settings.integrations.subtitle')}
 />
 {!manage ? <SettingsReadonlyBanner /> : null}

 <div className="mb-4 flex flex-wrap items-center gap-2">
 <label className="flex h-9 min-w-[220px] flex-1 items-center gap-2 rounded-[20px] bg-surface-2 shadow-card border-0 px-2.5 border-default">
 <Search className="size-4 shrink-0 text-ink-disabled" />
 <input
 value={query}
 onChange={(event) => setQuery(event.target.value)}
 placeholder={t('settings.integrations.search')}
 className="w-full bg-transparent text-body-md font-normal text-ink outline-none placeholder:text-ink-disabled text-ink-disabled"
 />
 {query ? (
 <IconButton
 icon={<X className="size-3.5" />}
 label={t('common.cancel')}
 variant="ghost"
 size="icon-sm"
 onClick={() => setQuery('')}
 className="size-6 text-ink-disabled"
 />
 ) : null}
 </label>
 </div>

 <div className="mb-6 flex flex-wrap items-center gap-1.5">
 <Button
 type="button"
 size="sm"
 variant={category === 'all' ? 'primary' : 'secondary'}
 onClick={() => setSearchParams({}, { replace: true })}
 >
 {t('settings.integrations.allCategories')}
 </Button>
 {categoryChips.map((cat) => (
 <Button
 key={cat}
 type="button"
 size="sm"
 variant={category === cat ? 'primary' : 'secondary'}
 onClick={() => setSearchParams({ cat }, { replace: true })}
 >
 {t(CATEGORY_LABEL[cat])}
 </Button>
 ))}
 </div>

 {loading ? (
 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
 {Array.from({ length: 6 }, (_, i) => (
 <div
 key={i}
 className="h-[190px] animate-pulse rounded-[20px] bg-surface shadow-card border-0 border-default bg-surface-0"
 />
 ))}
 </div>
 ) : filtered.length === 0 ? (
 <div className="rounded-2xl border border-dashed border-default px-4 py-16 text-center text-body-md text-ink-secondary border-default">
 {t('settings.integrations.noResults')}
 </div>
 ) : (
 <div className="space-y-8">
 {connected.length > 0 ? (
 <section>
 <h2 className="mb-3 text-th uppercase tracking-wide text-ink-secondary">
 {t('settings.integrations.connectedSection')}{' '}
 <span className="normal-case tracking-normal text-ink-disabled">
 {connected.length}
 </span>
 </h2>
 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
 {connected.map(renderCard)}
 </div>
 </section>
 ) : null}
 {restGroups.map((group) => (
 <section key={group.category}>
 <h2 className="mb-3 text-th uppercase tracking-wide text-ink-secondary">
 {t(CATEGORY_LABEL[group.category])}{' '}
 <span className="normal-case tracking-normal text-ink-disabled">
 {group.entries.length}
 </span>
 </h2>
 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
 {group.entries.map(renderCard)}
 </div>
 </section>
 ))}
 </div>
 )}

 <Sheet open={guide !== null} onOpenChange={(open) => !open && setGuide(null)}>
 <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
 <ModalHeader
 title={t('settings.integrations.guideTitle')}
 description={guide?.displayName ?? ''}
 onClose={() => setGuide(null)}
 />
 {guide ? (
 <ModalBody className="grid gap-5">
 <div className="flex items-center gap-3">
 <IntegrationLogo
 provider={guide.key}
 displayName={guide.displayName}
 logo={guide.logo || undefined}
 soon={Boolean(guide.comingSoon)}
 />
 <p className="text-body-md text-ink text-ink-disabled">
 {guide.description}
 </p>
 </div>
 {guideCaps.some((cap) => cap.ok) ? (
 <div>
 <h3 className="mb-2 text-th uppercase tracking-wide text-ink-secondary">
 {t('settings.integrations.guideCapabilities')}
 </h3>
 <ul className="grid gap-1.5">
 {guideCaps
 .filter((cap) => cap.ok)
 .map((cap) => (
 <li
 key={cap.key}
 className="flex items-center gap-2 text-body-md text-ink text-ink-disabled"
 >
 <Check className="size-3.5 text-tone-success-fg" />
 {t(cap.key)}
 </li>
 ))}
 </ul>
 </div>
 ) : null}
 {guide.setupSteps && guide.setupSteps.length > 0 ? (
 <ol className="grid gap-3">
 {guide.setupSteps.map((step, index) => (
 <li key={step.title} className="flex gap-3">
 <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-fill text-body-sm text-ink bg-surface-0 text-ink-disabled">
 {index + 1}
 </span>
 <span>
 <span className="block text-body-md text-ink text-ink-disabled">
 {step.title}
 </span>
 <span className="block text-[12.5px] leading-relaxed text-ink-secondary text-ink-disabled">
 {step.body}
 </span>
 </span>
 </li>
 ))}
 </ol>
 ) : null}
 {!guide.comingSoon && manage ? (
 <Button
 type="button"
 onClick={() => {
 navigate(`/app/settings/integrations/p/${guide.key}`)
 setGuide(null)
 }}
 >
 {guide.connectedCount > 0
 ? t('settings.integrations.manage')
 : t('settings.integrations.connect')}
 </Button>
 ) : null}
 </ModalBody>
 ) : null}
 </SheetContent>
 </Sheet>

 {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
 </div>
 )
}
