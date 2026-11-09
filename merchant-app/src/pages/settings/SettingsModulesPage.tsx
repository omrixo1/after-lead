import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  ClipboardList,
  Package,
  ShoppingCart,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { getSidebarModules, patchSidebarModules } from '@/lib/me-api'
import {
  DEFAULT_SIDEBAR_MODULES,
  notifySidebarModulesChanged,
  sanitizeSidebarModules,
  SIDEBAR_MODULE_KEYS,
  type SidebarModuleKey,
  type SidebarModules,
} from '@/lib/sidebar-modules'
import {
  SettingsDirtyBar,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

const MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

const MODULE_META: Record<
  SidebarModuleKey,
  { labelKey: MessageKey; helpKey: MessageKey; icon: LucideIcon }
> = {
  analytics: {
    labelKey: 'settings.modules.analytics',
    helpKey: 'settings.modules.analyticsHelp',
    icon: BarChart3,
  },
  finance: {
    labelKey: 'settings.modules.finance',
    helpKey: 'settings.modules.financeHelp',
    icon: Wallet,
  },
  orders: {
    labelKey: 'settings.modules.orders',
    helpKey: 'settings.modules.ordersHelp',
    icon: ShoppingCart,
  },
  products: {
    labelKey: 'settings.modules.products',
    helpKey: 'settings.modules.productsHelp',
    icon: Package,
  },
  procurement: {
    labelKey: 'settings.modules.procurement',
    helpKey: 'settings.modules.procurementHelp',
    icon: ClipboardList,
  },
  pos: {
    labelKey: 'settings.modules.pos',
    helpKey: 'settings.modules.posHelp',
    icon: Store,
  },
}

export function SettingsModulesPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')

  const [modules, setModules] = useState<SidebarModules | null>(null)
  const [initial, setInitial] = useState<SidebarModules | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    void (async () => {
      try {
        const res = await getSidebarModules(token)
        const clean = sanitizeSidebarModules(res.modules)
        setModules(clean)
        setInitial(clean)
      } catch (e) {
        showError(e instanceof Error ? e.message : String(e))
        setModules({ ...DEFAULT_SIDEBAR_MODULES })
        setInitial({ ...DEFAULT_SIDEBAR_MODULES })
      }
    })()
  }, [token, showError])

  const dirty = useMemo(
    () => JSON.stringify(modules) !== JSON.stringify(initial),
    [modules, initial],
  )
  useUnsavedGuard(dirty && canManage)

  const setModule = (key: SidebarModuleKey, value: boolean) => {
    if (!canManage) return
    setModules((m) => (m ? { ...m, [key]: value } : m))
  }

  const save = async () => {
    if (!token || !modules || !canManage) return
    setSaving(true)
    try {
      const res = await patchSidebarModules(token, modules)
      const clean = sanitizeSidebarModules(res.modules)
      setModules(clean)
      setInitial(clean)
      notifySidebarModulesChanged(clean)
      showSuccess(t('settings.modules.saved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  if (!modules) return <SettingsPageSkeleton />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.modules.title')}
        description={t('settings.modules.desc')}
      />
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />
      {!canManage ? <SettingsReadonlyBanner /> : null}

      <SettingsSection
        title={t('settings.modules.sectionTitle')}
        description={t('settings.modules.sectionDesc')}
      >
        <p className={sx.help}>{t('settings.modules.alwaysOn')}</p>
        <ul className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-700">
          {SIDEBAR_MODULE_KEYS.map((key) => {
            const meta = MODULE_META[key]
            const Icon = meta.icon
            return (
              <li key={key} className="flex items-center gap-4 py-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                  <Icon className="size-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className={sx.label}>{t(meta.labelKey)}</span>
                  <p className={sx.help}>{t(meta.helpKey)}</p>
                </div>
                <Switch
                  checked={modules[key]}
                  disabled={!canManage}
                  onCheckedChange={(v) => setModule(key, v)}
                  aria-label={t(meta.labelKey)}
                />
              </li>
            )
          })}
        </ul>
      </SettingsSection>

      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onCancel={() => initial && setModules({ ...initial })}
        />
      ) : null}
    </div>
  )
}
