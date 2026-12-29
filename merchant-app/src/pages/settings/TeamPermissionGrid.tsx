import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Button, Checkbox, Switch, useConfirm } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_MODULES,
  PERMISSION_PRESETS,
  PERMISSIONS,
  applyPermissionToggle,
  permissionDescKey,
  permissionLabelKey,
  permissionModuleLabelKey,
  permissionPageLabelKey,
  permissionPresetLabelKey,
  persistPermissionKeys,
  type PermissionPresetId,
} from '@/lib/team-permissions'
import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'

const PRESET_IDS = Object.keys(PERMISSION_PRESETS) as PermissionPresetId[]
const DANGEROUS = new Set(PERMISSIONS.filter((row) => row.dangerous).map((row) => row.key))

function pageVisible(granted: Set<string>, viewKey: string) {
  if (granted.has(viewKey)) return true
  if (viewKey === 'orders.view' && granted.has('orders.view_assigned')) return true
  if (viewKey === 'confirmation.view' && granted.has('confirmation.view_assigned')) return true
  return false
}

export function TeamPermissionGrid({
  permissions,
  onChange,
}: {
  permissions: string[]
  onChange: (next: string[]) => void
}) {
  const { t } = useI18n()
  const confirm = useConfirm()
  const [query, setQuery] = useState('')
  const [preset, setPreset] = useState<PermissionPresetId | ''>('')
  const granted = useMemo(() => new Set(persistPermissionKeys(permissions)), [permissions])

  const visibleModules = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return PERMISSION_MODULES
    return PERMISSION_MODULES.map((module) => ({
      ...module,
      pages: module.pages.filter((page) => {
        const pageLabel = t(permissionPageLabelKey(module.id, page.id.split('.').slice(1).join('.'))).toLowerCase()
        const moduleLabel = t(permissionModuleLabelKey(module.id)).toLowerCase()
        const keys = [page.viewKey, ...page.actions]
        return (
          moduleLabel.includes(q) ||
          pageLabel.includes(q) ||
          keys.some((key) => t(permissionLabelKey(key)).toLowerCase().includes(q) || key.includes(q))
        )
      }),
    })).filter((module) => module.pages.length > 0)
  }, [query, t])

  async function toggle(key: string, on: boolean) {
    if (on && DANGEROUS.has(key)) {
      const ok = await confirm({
        title: t(permissionLabelKey(key)),
        description: t('settings.teams.dangerConfirm'),
        tone: 'danger',
        confirmLabel: t('settings.teams.dangerConfirmAction'),
        cancelLabel: t('common.cancel'),
      })
      if (!ok) return
    }
    onChange(applyPermissionToggle([...granted], key, on))
  }

  function toggleModule(moduleId: string, on: boolean) {
    const module = PERMISSION_MODULES.find((row) => row.id === moduleId)
    if (!module) return
    let next = [...granted]
    for (const page of module.pages) {
      next = applyPermissionToggle(next, page.viewKey, on)
      if (on) {
        for (const action of page.actions) next = applyPermissionToggle(next, action, true)
      }
    }
    onChange(next)
  }

  const previewPages = PERMISSION_MODULES.flatMap((module) =>
    module.pages
      .filter((page) => pageVisible(granted, page.viewKey))
      .map((page) => ({
        module: t(permissionModuleLabelKey(module.id)),
        page: t(permissionPageLabelKey(module.id, page.id.split('.').slice(1).join('.'))),
      })),
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              className={cn(sx.control, 'ps-9')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('settings.teams.searchPerms')}
              aria-label={t('settings.teams.searchPerms')}
            />
          </div>
          <select
            className={sx.control}
            value={preset}
            onChange={(event) => setPreset(event.target.value as PermissionPresetId | '')}
            aria-label={t('settings.teams.preset')}
          >
            <option value="">{t('settings.teams.preset')}</option>
            {PRESET_IDS.map((id) => (
              <option key={id} value={id}>
                {t(permissionPresetLabelKey(id))}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="secondary"
            disabled={!preset}
            onClick={() => {
              if (!preset) return
              onChange([...PERMISSION_PRESETS[preset]])
            }}
          >
            {t('settings.teams.presetApply')}
          </Button>
        </div>

        {visibleModules.map((module) => {
          const keys = module.pages.flatMap((page) => [page.viewKey, ...page.actions])
          const allOn = keys.every((key) => granted.has(key))
          return (
            <section key={module.id} className={sx.section}>
              <div className={cn(sx.sectionHead, 'flex items-center justify-between gap-3')}>
                <h3 className={sx.sectionTitle}>{t(permissionModuleLabelKey(module.id))}</h3>
                <label className="flex items-center gap-2 text-body-xs text-neutral-500">
                  {t('settings.teams.moduleAll')}
                  <Switch size="sm" checked={allOn} onCheckedChange={(value) => toggleModule(module.id, value === true)} />
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-body-sm">
                  <thead>
                    <tr className="text-neutral-500">
                      <th className="px-3 py-1.5 font-medium">{t(permissionModuleLabelKey(module.id))}</th>
                      <th className="px-3 py-1.5 font-medium">{t('settings.teams.col.view')}</th>
                      <th className="px-3 py-1.5 font-medium">{t('settings.teams.col.permissions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {module.pages.map((page) => (
                      <tr key={page.id} className="border-t border-neutral-100 dark:border-neutral-800">
                        <td className="px-3 py-2 align-top">
                          {t(permissionPageLabelKey(module.id, page.id.split('.').slice(1).join('.')))}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <Checkbox
                            checked={granted.has(page.viewKey)}
                            onCheckedChange={(value) => void toggle(page.viewKey, value === true)}
                            aria-label={t(permissionLabelKey(page.viewKey))}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-2">
                            {page.actions.map((key) => {
                              const dangerous = DANGEROUS.has(key)
                              return (
                                <label
                                  key={key}
                                  title={t(permissionDescKey(key))}
                                  className={cn(
                                    'flex items-center gap-1.5 rounded-md px-1.5 py-0.5',
                                    dangerous && 'text-red-700 dark:text-red-300',
                                  )}
                                >
                                  <Checkbox
                                    checked={granted.has(key)}
                                    onCheckedChange={(value) => void toggle(key, value === true)}
                                    aria-label={t(permissionLabelKey(key))}
                                  />
                                  {t(permissionLabelKey(key))}
                                </label>
                              )
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        })}
        <p className="text-body-xs text-neutral-400">
          {granted.size}/{ALL_PERMISSION_KEYS.length}
        </p>
      </div>
      <aside className={sx.card}>
        <h3 className="mb-2 text-label">{t('settings.teams.preview')}</h3>
        {previewPages.length === 0 ? (
          <p className="text-body-sm text-neutral-400">{t('settings.teams.previewEmpty')}</p>
        ) : (
          <ul className="space-y-1 text-body-sm">
            {previewPages.map((row) => (
              <li key={`${row.module}-${row.page}`}>
                <span className="text-neutral-400">{row.module}</span>
                {' · '}
                {row.page}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  )
}
