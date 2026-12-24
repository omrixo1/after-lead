import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Check, Plus, X } from 'lucide-react'
import { useBlocker } from 'react-router-dom'

import {
  AnimatedTabs,
  Banner,
  Button,
  InfoTip,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  toast as toastApi,
  useConfirm,
  type ModalSize,
} from '@afterlead/ui'
import { ChevronDown } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export { SettingsPageSkeleton } from './settings-page-skeleton'
export { settingsNavSx } from './settings-nav-sx'

/**
 * Shared settings visual system (docs/design/settings-v3.html).
 * Spacing tokens: 4 / 8 / 12 / 16 / 22 / 32.
 */
export const sx = {
  page: 'w-full pb-8',
  title: 'text-settings-title text-neutral-900 dark:text-neutral-50',
  pageDesc: 'mt-1 truncate text-settings-desc text-[#6b6b6b] dark:text-neutral-300',
  sectionTitle: 'text-settings-section text-neutral-900 dark:text-neutral-50',
  sectionDesc: 'mt-0.5 text-settings-help text-[#6b6b6b] dark:text-neutral-300',
  label: 'text-settings-label text-[#444] dark:text-neutral-100',
  help: 'text-settings-help text-[#777] dark:text-neutral-300',
  helpLink:
    'font-semibold text-neutral-900 underline underline-offset-2 dark:text-neutral-50',
  card: 'rounded-[12px] border border-[#e6e6e8] bg-white p-[18px] dark:border-neutral-700 dark:bg-neutral-950',
  helperLine: 'mt-2.5 text-settings-help text-[#777] dark:text-neutral-400',
  fieldGrid: 'grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4',
  fieldPhone: 'w-full',
  fieldPostal: 'w-[120px] max-w-full',
  fieldSelect: 'w-full',
  fieldPassword: 'w-full',
  fieldNumber: 'w-[120px] max-w-full',
  fieldTime: 'w-[120px] max-w-full',
  fieldDate: 'w-[160px] max-w-full',
  sections: 'grid grid-cols-1 items-start gap-4 min-[1200px]:grid-cols-2',
  section:
    'min-w-0 overflow-hidden rounded-[12px] border border-[#e6e6e8] bg-white dark:border-neutral-700 dark:bg-neutral-950',
  sectionHead:
    'border-b border-[#f0f0f2] px-[18px] py-[14px] dark:border-neutral-800',
  sectionBody: 'flex min-w-0 flex-col gap-4 px-[18px] py-4',
  kvLabel: 'text-settings-help text-[#777] dark:text-neutral-400',
  kvValue: 'mt-[3px] text-settings-desc font-medium text-neutral-900 dark:text-neutral-50',
  control: cn(
    'h-9 w-full rounded-[9px] border border-[#dcdcde] bg-white px-3 text-body-md text-neutral-900 outline-none',
    'placeholder:text-neutral-400',
    'focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15',
    'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400',
    'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500',
    'dark:focus:border-neutral-400 dark:focus:ring-white/20',
    'dark:disabled:bg-neutral-900 dark:disabled:text-neutral-500',
  ),
  btnSecondary: cn(
    'inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] px-3',
    'border border-[#dcdcde] bg-white text-button font-semibold text-neutral-900',
    'hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100',
    'dark:hover:bg-neutral-800',
  ),
} as const

export type SettingsFieldKind = 'text' | 'select' | 'number' | 'time' | 'date' | 'full'

function fieldWidthClass(kind: SettingsFieldKind | undefined): string {
  if (kind === 'number' || kind === 'time') return sx.fieldNumber
  if (kind === 'date') return sx.fieldDate
  return 'w-full'
}

export function SettingsSoonPill({ label }: { label?: string }) {
  const { t } = useI18n()
  const text = label ?? t('settings.common.soon')
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
      {text}
    </span>
  )
}

export function SettingsReadonlyBanner() {
  const { t } = useI18n()
  return <Banner tone="warning" title={t('settings.common.readonly')} className="mb-4" />
}

export function SettingsPageHeader({
  title,
  tip,
  description,
  subtitle,
  action,
}: {
  title: string
  tip?: string
  description?: string
  subtitle?: string
  action?: ReactNode
}) {
  const line = subtitle ?? description ?? tip
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className={sx.title}>{title}</h1>
        {line ? <p className={sx.pageDesc}>{line}</p> : null}
      </div>
      {action}
    </div>
  )
}

/** Title + subtitle on the left, sub-tabs / actions on the right. */
export function SettingsPageHead({
  title,
  subtitle,
  tabs,
  action,
}: {
  title: string
  subtitle?: string
  tabs?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
      <SettingsPageHeader title={title} subtitle={subtitle} />
      {tabs || action ? (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {action}
          {tabs}
        </div>
      ) : null}
    </div>
  )
}

/** Page-level sub-tabs: grey track, white active pill. */
export function SettingsPageTabs({
  items,
  value,
  onChange,
  ariaLabel,
  flush,
}: {
  items: { id: string; label: string; count?: number }[]
  value: string
  onChange: (id: string) => void
  ariaLabel?: string
  /** Sit in the header row (no extra vertical margin). */
  flush?: boolean
}) {
  return (
    <div className={flush ? undefined : 'mt-[18px] mb-[22px]'} data-skeleton-block="tabs">
      <AnimatedTabs
        variant="track"
        ariaLabel={ariaLabel}
        items={items}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}

/** Hub chrome: title + one-line subtitle on the left, segmented tabs on the right. */
export function SettingsHubPage({
  title,
  subtitle,
  tabs,
  tabValue,
  onTabChange,
  tabAria,
  action,
  children,
}: {
  title: string
  subtitle?: string
  tabs?: { id: string; label: string; count?: number }[]
  tabValue?: string
  onTabChange?: (id: string) => void
  tabAria?: string
  action?: ReactNode
  children: ReactNode
}) {
  const hasTabs = Boolean(tabs && tabValue && onTabChange)
  return (
    <div className={sx.page}>
      <SettingsPageHead
        title={title}
        subtitle={subtitle}
        action={action}
        tabs={
          hasTabs ? (
            <SettingsPageTabs
              items={tabs!}
              value={tabValue!}
              onChange={onTabChange!}
              ariaLabel={tabAria ?? title}
              flush
            />
          ) : undefined
        }
      />
      {children}
    </div>
  )
}

export function SettingsSections({
  children,
  className,
  id,
}: {
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <div id={id} className={cn(sx.sections, className)}>
      {children}
    </div>
  )
}

/** Settings section card. `span="1"` is a half-width card at ≥1200px; `"2"` is full width. */
export function SettingsSection({
  title,
  tip,
  description,
  helper,
  children,
  className,
  id,
  span = '2',
  tone = 'default',
}: {
  title: string
  tip?: string
  description?: string
  helper?: string
  children: ReactNode
  className?: string
  id?: string
  span?: '1' | '2'
  tone?: 'default' | 'danger'
}) {
  const help = helper ?? description ?? tip
  return (
    <section
      id={id}
      className={cn(
        sx.section,
        span === '2' && 'min-[1200px]:col-span-2',
        tone === 'danger' && 'border-[#F5C2C2] dark:border-red-500/40',
        className,
      )}
    >
      <div className={sx.sectionHead}>
        <h2 className={cn(sx.sectionTitle, tone === 'danger' && 'text-[#B91C1C] dark:text-red-300')}>{title}</h2>
        {help ? <p className={sx.sectionDesc}>{help}</p> : null}
      </div>
      <div className={sx.sectionBody}>{children}</div>
    </section>
  )
}

/** Auto-fit field grid inside a settings card (≈4 fields when the card is wide). */
export function SettingsFieldGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn(sx.fieldGrid, className)}>{children}</div>
}

/** Read-only key/value grid (2 columns). */
export function SettingsKvGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn('grid grid-cols-2 gap-x-5 gap-y-[14px]', className)}>{children}</div>
}

export function SettingsKv({
  label,
  children,
  muted,
}: {
  label: string
  children: ReactNode
  muted?: boolean
}) {
  return (
    <div className="min-w-0">
      <div className={sx.kvLabel}>{label}</div>
      <div className={cn(sx.kvValue, muted && 'font-normal text-[#777] dark:text-neutral-400')}>{children}</div>
    </div>
  )
}

/** Account action row: label/value on the left, button on the right. */
export function SettingsActionRow({
  label,
  children,
  action,
}: {
  label: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className={sx.kvLabel}>{label}</div>
        <div className={sx.kvValue}>{children}</div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}

/** Full-width danger card: title + description on the left, action on the right. */
export function SettingsDangerCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string
  description?: string
  action?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        sx.section,
        'min-[1200px]:col-span-2 border-[#F5C2C2] dark:border-red-500/40',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 px-[18px] py-4">
        <div className="min-w-0">
          <h2 className="text-settings-section text-[#B91C1C] dark:text-red-300">{title}</h2>
          {description ? <p className={sx.sectionDesc}>{description}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children ? <div className="border-t border-[#f0f0f2] px-[18px] py-4 dark:border-neutral-800">{children}</div> : null}
    </section>
  )
}

/** Alias used by the simplification pass. */
export const SettingsCard = SettingsSection

/** Collapsed “Avancé” block for rare options. */
export function SettingsAdvanced({
  children,
  title,
}: {
  children: ReactNode
  title?: string
}) {
  const { t } = useI18n()
  return (
    <details className="group rounded-xl border border-dashed border-neutral-300 bg-surface-2/60 open:border-solid open:border-surface-border dark:border-neutral-600">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-body-md text-neutral-700 marker:content-none dark:text-neutral-200 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        {title ?? t('settings.common.advanced')}
      </summary>
      <div className="space-y-3 border-t border-neutral-200 px-4 py-3 dark:border-neutral-700">{children}</div>
    </details>
  )
}

export function SettingsField({
  label,
  help,
  tip,
  children,
  className,
  span,
  kind = 'text',
}: {
  label: string
  help?: string
  tip?: string
  children: ReactNode
  className?: string
  /** Span both columns of `SettingsFieldGrid` (address, description). */
  span?: 1 | 2
  kind?: SettingsFieldKind
}) {
  return (
    <div className={cn(span === 2 && 'col-span-full', className)}>
      <label className="block">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className={sx.label}>{label}</span>
          {tip ? <InfoTip text={tip} /> : null}
        </span>
        <div className={cn('mt-1.5', fieldWidthClass(kind))}>{children}</div>
        {!tip && help ? <p className={cn(sx.help, 'mt-1.5')}>{help}</p> : null}
      </label>
    </div>
  )
}

export function SettingsHelper({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <p className={cn(sx.helperLine, className)}>{children}</p>
}

/** Exclusive 2–4 options inside a card. */
export function SettingsSegmented({
  items,
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  items: { id: string; label: string }[]
  value: string
  onChange: (id: string) => void
  ariaLabel?: string
  disabled?: boolean
}) {
  return (
    <div className={cn(disabled && 'pointer-events-none opacity-60')}>
      <AnimatedTabs
        variant="track"
        ariaLabel={ariaLabel}
        items={items}
        value={value}
        onChange={onChange}
      />
    </div>
  )
}

export function SettingsToggleChip({
  active,
  onClick,
  disabled,
  children,
  className,
}: {
  active: boolean
  onClick: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-[34px] min-w-[46px] items-center justify-center rounded-[9px] px-2.5 text-button font-semibold',
        active
          ? 'border border-[#FDD3B8] bg-[#FFF1E8] text-[#C2410C]'
          : 'border border-dashed border-[#d6d6d6] bg-white text-[#999] dark:border-neutral-600 dark:bg-transparent dark:text-neutral-400',
        disabled && 'opacity-60',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function SettingsToggleChipGroup({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn('flex flex-wrap gap-1.5', className)}>{children}</div>
}

export function SettingsListChip({
  children,
  onRemove,
  removeLabel,
  disabled,
}: {
  children: ReactNode
  onRemove?: () => void
  removeLabel?: string
  disabled?: boolean
}) {
  return (
    <span className="mb-1.5 me-1.5 inline-flex h-7 items-center gap-1.5 rounded-full bg-[#f1f1f3] px-2.5 text-button font-medium dark:bg-neutral-800">
      {children}
      {onRemove ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onRemove}
          aria-label={removeLabel}
          className="text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </span>
  )
}

export function SettingsListRow({
  children,
  onEdit,
  onRemove,
  editLabel,
  removeLabel,
  disabled,
}: {
  children: ReactNode
  onEdit?: () => void
  onRemove?: () => void
  editLabel?: string
  removeLabel?: string
  disabled?: boolean
}) {
  const { t } = useI18n()
  return (
    <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#e6e6e8] px-3 py-2 dark:border-neutral-700">
      <div className="min-w-0 text-body-md">{children}</div>
      <div className="flex shrink-0 items-center gap-2">
        {onEdit ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onEdit}
            className="text-button font-semibold text-neutral-900 underline-offset-2 hover:underline dark:text-neutral-50"
          >
            {editLabel ?? t('settings.common.edit')}
          </button>
        ) : null}
        {onRemove ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onRemove}
            aria-label={removeLabel ?? t('common.remove')}
            className="text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function SettingsAddButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={sx.btnSecondary}>
      <Plus className="size-3.5" />
      {children}
    </button>
  )
}

export function SettingsEmptyList({
  children,
  action,
}: {
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[10px] border border-dashed border-[#dcdcde] px-3.5 py-3 text-settings-help text-[#777] dark:border-neutral-600">
      <span className="min-w-0">{children}</span>
      {action}
    </div>
  )
}

export function SettingsToggleRow({
  label,
  help,
  helpLines,
  tip,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string
  /** @deprecated Prefer `tip`. */
  help?: string
  /** Short helper lines under the label, one paragraph each (e.g. what ON and OFF do). */
  helpLines?: string[]
  tip?: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[#e7e7e9] py-3 last:border-b-0 dark:border-neutral-700">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={sx.label}>{label}</span>
          {tip ? <InfoTip text={tip} /> : null}
        </div>
        {!tip && help ? <p className={sx.help}>{help}</p> : null}
        {helpLines?.map((line) => (
          <p key={line} className={sx.help}>
            {line}
          </p>
        ))}
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={label}
      />
    </div>
  )
}

/**
 * @deprecated Prefer `toast.success/error` from `@afterlead/ui` (ToastHost in MotionRoot).
 * Kept as a no-op bridge so call sites that still render `<SettingsToast />` do not double-fire.
 * Messages are pushed via `useSettingsToast` → global host.
 */
export function SettingsToast(_props: {
  message: string
  tone?: 'success' | 'error'
  onDismiss?: () => void
}) {
  return null
}

export function SettingsDirtyBar({
  dirty,
  saving,
  onCancel,
  onSave,
  error,
  summary,
}: {
  dirty: boolean
  saving?: boolean
  onCancel: () => void
  onSave: () => void
  error?: string | null
  summary?: string | null
}) {
  const { t } = useI18n()
  const open = dirty || Boolean(error)
  const isError = Boolean(error) && !dirty

  useEffect(() => {
    if (!dirty || saving) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        onSave()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dirty, saving, onSave])

  if (!open) return null

  return (
    <div
      className={cn(
        'sticky bottom-0 z-40 mt-8 flex h-14 items-center justify-between gap-3',
        'border-t bg-white px-0 shadow-[0_-6px_18px_-12px_rgba(0,0,0,0.2)]',
        isError
          ? 'border-red-200 dark:border-red-500/25 dark:bg-red-950'
          : 'border-[#e7e7e9] dark:border-neutral-800 dark:bg-neutral-950',
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            'size-2 shrink-0 rounded-full',
            isError ? 'bg-red-500' : 'bg-[#F59E0B]',
          )}
        />
        <div className="min-w-0">
          <p
            className={cn(
              'truncate text-body-md',
              isError ? 'text-red-950 dark:text-red-50' : 'text-neutral-900 dark:text-neutral-100',
            )}
          >
            {dirty ? t('settings.common.unsavedChanges') : t('common.error')}
          </p>
          {error || summary?.trim() ? (
            <p
              className={cn(
                'truncate text-settings-help',
                isError ? 'text-red-700/90 dark:text-red-200/80' : 'text-neutral-500 dark:text-neutral-400',
              )}
            >
              {error ? error : summary}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button variant="primary" size="sm" loading={saving} disabled={!dirty} onClick={onSave}>
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}

type DirtyCtx = {
  dirty: boolean
  setDirty: (v: boolean) => void
}

const SettingsDirtyContext = createContext<DirtyCtx | null>(null)

export function SettingsDirtyProvider({ children }: { children: ReactNode }) {
  const [dirty, setDirty] = useState(false)
  const value = useMemo(() => ({ dirty, setDirty }), [dirty])
  return <SettingsDirtyContext.Provider value={value}>{children}</SettingsDirtyContext.Provider>
}

export function useSettingsDirty() {
  return useContext(SettingsDirtyContext)
}

/** Warn on in-app navigation when dirty. Tab close still uses the browser beforeunload prompt. */
export function useUnsavedGuard(dirty: boolean) {
  const { t } = useI18n()
  const confirm = useConfirm()
  const blocker = useBlocker(dirty)
  const asking = useRef(false)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (asking.current) return
    asking.current = true
    void confirm({
      title: t('dialog.unsavedTitle'),
      description: t('dialog.unsavedBody'),
      confirmLabel: t('dialog.leave'),
      cancelLabel: t('dialog.stay'),
    }).then((ok) => {
      asking.current = false
      if (ok) blocker.proceed()
      else blocker.reset()
    })
  }, [blocker, confirm, t])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])
}

export function useSettingsToast() {
  const showSuccess = useCallback((message: string) => {
    toastApi.success(message)
  }, [])
  const showError = useCallback((message: string) => {
    toastApi.error(message)
  }, [])
  const dismiss = useCallback(() => {
    toastApi.clear()
  }, [])
  // Legacy shape: pages still destructure `toast` for conditional render — always null now.
  return { toast: null as { message: string; tone: 'success' | 'error' } | null, showSuccess, showError, dismiss }
}

/** Settings modal shell → shared Modal primitives (sm 400 / md 600 / lg 760). */
export function SettingsModalContent({
  children,
  className,
  size = 'md',
}: {
  children: ReactNode
  className?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const mapped: ModalSize = size === 'xl' || size === 'lg' ? 'lg' : size === 'sm' ? 'sm' : 'md'
  return (
    <ModalContent size={mapped} className={className}>
      {children}
    </ModalContent>
  )
}

export function SettingsModalHeader({
  icon,
  title,
  description,
  tone = 'default',
  onClose,
}: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  tone?: 'default' | 'warning' | 'danger'
  onClose?: () => void
}) {
  return (
    <ModalHeader
      icon={icon}
      title={title}
      description={description}
      tone={tone === 'danger' ? 'danger' : 'default'}
      onClose={onClose}
    />
  )
}

export function SettingsModalBody({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <ModalBody className={className}>{children}</ModalBody>
}

export function SettingsModalFooter({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <ModalFooter className={className}>{children}</ModalFooter>
}

/** Selectable option row for confirm dialogs. */
export function SettingsChoiceCard({
  selected,
  onSelect,
  title,
  description,
  tip,
  tone = 'default',
}: {
  selected: boolean
  onSelect: () => void
  title: string
  description?: string
  tip?: string
  tone?: 'default' | 'danger'
}) {
  return (
    <Button
      variant="ghost"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        'flex h-auto w-full items-start justify-start gap-3 whitespace-normal rounded-xl border p-3.5 text-start font-normal transition-colors active:scale-100',
        tone === 'danger'
          ? selected
            ? 'border-red-500 bg-red-50 dark:border-red-500 dark:bg-red-950/40'
            : 'border-red-200 hover:bg-red-50/70 dark:border-red-500/30 dark:hover:bg-red-950/20'
          : selected
            ? 'border-primary bg-orange-50 dark:border-primary dark:bg-primary/15'
            : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-600 dark:hover:bg-neutral-800/50',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2',
          selected
            ? tone === 'danger'
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-primary bg-primary text-primary-foreground'
            : 'border-neutral-300 dark:border-neutral-500',
        )}
      >
        {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            'inline-flex flex-wrap items-center gap-1.5 text-body-md',
            tone === 'danger' && selected
              ? 'text-red-800 dark:text-red-200'
              : 'text-neutral-900 dark:text-neutral-50',
          )}
        >
          <span>{title}</span>
          {tip ? (
            <span
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <InfoTip text={tip} />
            </span>
          ) : null}
        </span>
        {description ? (
          <span
            className={cn(
              'mt-0.5 block text-body-sm',
              tone === 'danger'
                ? 'text-red-700/80 dark:text-red-300/80'
                : 'text-neutral-600 dark:text-neutral-300',
            )}
          >
            {description}
          </span>
        ) : null}
      </span>
    </Button>
  )
}
