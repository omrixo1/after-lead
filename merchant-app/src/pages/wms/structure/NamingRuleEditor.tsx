import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import {
  DEFAULT_STRUCTURE_NAMING_RULE,
  formatStructureCode,
  validateStructureNamingRule,
} from '@afterlead/shared'
import { toast, typo } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { fetchStructureSettings, saveStructureNamingRule } from '@/lib/wms-structure-api'

import { structureErrorMessage } from './structure-utils'

const TOKENS = ['aisle', 'rack', 'level', 'bin', 'zone'] as const

/** Naming rule field + live example (A-01-2-03). Used in the Structure page and in settings. */
export function NamingRuleField({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  const err = validateStructureNamingRule(value)
  const example = err
    ? '—'
    : formatStructureCode(value, { aisle: 'A', rack: 1, level: 2, bin: 3, zone: t('wms.structure.rule.exampleZone') })

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="naming-rule">{t('wms.structure.rule.label')}</Label>
        <Input
          id="naming-rule"
          value={value}
          disabled={disabled}
          maxLength={60}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {TOKENS.map((token) => (
          <Button
            key={token}
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => onChange(`${value}{${token}}`)}
            className="h-6 px-2 font-mono text-[11px]"
            title={t(`wms.structure.rule.token.${token}` as MessageKey)}
          >
            {`{${token}}`}
          </Button>
        ))}
      </div>
      <div
        className={cn(
          'rounded-lg px-3 py-2.5',
          err ? 'bg-rose-500/10 text-rose-800 dark:text-rose-200' : 'bg-neutral-50 dark:bg-white/[0.04]',
        )}
      >
        {err ? (
          <p className="text-[12px]">{t(`wms.structure.err.NAMING_RULE_${err}` as MessageKey, { detail: '' })}</p>
        ) : (
          <>
            <p className={typo.meta}>{t('wms.structure.rule.example')}</p>
            <p className="mt-0.5 font-mono text-[18px] font-semibold">{example}</p>
            <p className={cn(typo.meta, 'mt-1')}>{t('wms.structure.rule.exampleExplain')}</p>
          </>
        )}
      </div>
    </div>
  )
}

function useNamingRuleQuery() {
  const { token } = useAuth()
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope ? queryKeys.wms.structureSettings(scope) : ['wms', 'structureSettings', 'disabled'],
    queryFn: () => fetchStructureSettings(token!),
    enabled: Boolean(token && scope),
    staleTime: 5 * 60_000,
  })
}

/** Inline editor with its own Save (settings page — separate from the inventory draft). */
export function NamingRuleInline({ canEdit }: { canEdit: boolean }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const settings = useNamingRuleQuery()
  const [value, setValue] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const saved = settings.data?.namingRule ?? DEFAULT_STRUCTURE_NAMING_RULE
  const current = value ?? saved

  const save = async () => {
    if (!token || validateStructureNamingRule(current)) return
    setBusy(true)
    try {
      await saveStructureNamingRule(token, current.trim())
      if (scope) await qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
      setValue(null)
      toast.success(t('wms.structure.rule.saved'))
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <NamingRuleField value={current} onChange={setValue} disabled={!canEdit || settings.isLoading} />
      <p className={typo.meta}>{t('wms.structure.rule.help')}</p>
      {canEdit ? (
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            loading={busy}
            disabled={current === saved || Boolean(validateStructureNamingRule(current))}
            onClick={() => void save()}
          >
            {t('common.save')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={current === DEFAULT_STRUCTURE_NAMING_RULE}
            onClick={() => setValue(DEFAULT_STRUCTURE_NAMING_RULE)}
          >
            <RotateCcw className="size-3.5" />
            {t('wms.structure.rule.reset')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function NamingRuleDialog({
  open,
  onOpenChange,
  canEdit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  canEdit: boolean
}) {
  const settings = useNamingRuleQuery()
  const saved = settings.data?.namingRule ?? DEFAULT_STRUCTURE_NAMING_RULE
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 sm:max-w-md">
        {open ? <NamingRuleDialogBody key={saved} saved={saved} canEdit={canEdit} onOpenChange={onOpenChange} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function NamingRuleDialogBody({
  saved,
  canEdit,
  onOpenChange,
}: {
  saved: string
  canEdit: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const [value, setValue] = useState(saved)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!token || validateStructureNamingRule(value)) return
    setBusy(true)
    try {
      await saveStructureNamingRule(token, value.trim())
      if (scope) await qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
      toast.success(t('wms.structure.rule.saved'))
      onOpenChange(false)
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DialogHeader className="px-5 pt-5">
        <DialogTitle>{t('wms.structure.rule.title')}</DialogTitle>
        <DialogDescription>{t('wms.structure.rule.help')}</DialogDescription>
      </DialogHeader>
      <div className="px-5">
        <NamingRuleField value={value} onChange={setValue} disabled={!canEdit} />
      </div>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          disabled={!canEdit || value === DEFAULT_STRUCTURE_NAMING_RULE}
          onClick={() => setValue(DEFAULT_STRUCTURE_NAMING_RULE)}
        >
          <RotateCcw className="size-3.5" />
          {t('wms.structure.rule.reset')}
        </Button>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            loading={busy}
            disabled={!canEdit || Boolean(validateStructureNamingRule(value))}
            onClick={() => void save()}
          >
            {t('common.save')}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}
