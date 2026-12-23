import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { useBlocker } from 'react-router-dom'

import {
  Banner,
  Button,
  InfoTip,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  toast as toastApi,
  type ModalSize,
} from '@afterlead/ui'
import { ChevronDown } from 'lucide-react'

import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export { SettingsPageSkeleton } from './settings-page-skeleton'
export { settingsNavSx } from './settings-nav-sx'

/**
 * Shared settings visual system.
 * Neutral scale chosen for WCAG AA on both light cards and dark surfaces.
 */
export const sx = {
  // Settings forms: Shopify-admin measure, 960 px, centered.
  page: 'mx-auto w-full max-w-[960px] pb-8',
  title: 'text-chart-value leading-7 text-neutral-900 dark:text-neutral-50',
  pageDesc: 'mt-1 text-heading-md text-neutral-600 dark:text-neutral-300',
  sectionTitle: 'text-heading-lg leading-5 text-neutral-900 dark:text-neutral-50',
  sectionDesc: 'mt-1 text-label-sm leading-4 text-neutral-600 dark:text-neutral-300',
  label: 'text-label text-neutral-800 dark:text-neutral-100',
  help: 'mt-1.5 text-label-sm font-normal leading-4 text-neutral-600 dark:text-neutral-300',
  card: 'rounded-xl border border-surface-border bg-surface-2 p-5 shadow-card',
  helperLine: 'mt-1 text-label-sm text-neutral-500 dark:text-neutral-400',
  fieldGrid: 'grid grid-cols-1 gap-4 lg:grid-cols-2',
  fieldPhone: 'max-w-[240px]',
  fieldPostal: 'max-w-[120px]',
  fieldSelect: 'max-w-[240px]',
  fieldPassword: 'max-w-[360px]',
  sections: 'space-y-6',
  control: cn(
    'h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-body-md text-neutral-900 outline-none',
    'placeholder:text-neutral-400',
    'focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15',
    'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400',
    'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500',
    'dark:focus:border-neutral-400 dark:focus:ring-white/20',
    'dark:disabled:bg-neutral-900 dark:disabled:text-neutral-500',
  ),
  btnSecondary: cn(
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5',
    'border border-neutral-200 bg-white text-body-md text-neutral-800',
    'hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100',
    'dark:hover:bg-neutral-800',
  ),
} as const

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
  return <Banner tone="warning" title={t('settings.common.readonly')} className="mb-5" />
}

export function SettingsPageHeader({
  title,
  tip,
  action,
}: {
  title: string
  tip?: string
  /** @deprecated Prefer `tip`. Non affiché. */
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
        <h1 className={sx.title}>{title}</h1>
        {tip ? <InfoTip text={tip} /> : null}
      </div>
      {action}
    </div>
  )
}

/** Settings section: title + one-line help on the left, field card on the right. */
export function SettingsSection({
  title,
  tip,
  /** @deprecated Prefer `tip` (InfoTip). Kept for gradual migration. */
  description,
  helper,
  children,
  className,
  id,
}: {
  title: string
  tip?: string
  description?: string
  /** Optional ≤8-word helper under the title (only when it prevents a mistake). */
  helper?: string
  children: ReactNode
  className?: string
  id?: string
}) {
  const help = helper ?? description ?? tip
  return (
    <section id={id} className={cn('flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6', className)}>
      <div className="w-full shrink-0 lg:w-[280px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className={sx.sectionTitle}>{title}</h2>
          {tip && help !== tip ? <InfoTip text={tip} /> : null}
        </div>
        {help ? <p className={sx.sectionDesc}>{help}</p> : null}
      </div>
      <div className={cn(sx.card, 'min-w-0 flex-1')}>
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </section>
  )
}

/** Two-column field grid inside a settings card (gap 16). */
export function SettingsFieldGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={cn(sx.fieldGrid, className)}>{children}</div>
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
}: {
  label: string
  /** @deprecated Prefer `tip`. */
  help?: string
  tip?: string
  children: ReactNode
  className?: string
  /** Span both columns of `SettingsFieldGrid` (address, description). */
  span?: 1 | 2
}) {
  return (
    <div className={cn(span === 2 && 'lg:col-span-2', className)}>
      <label className="block">
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className={sx.label}>{label}</span>
          {tip ? <InfoTip text={tip} /> : null}
        </span>
        <div className="mt-1.5">{children}</div>
        {!tip && help ? <p className={sx.help}>{help}</p> : null}
      </label>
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
    <div className="flex items-center justify-between gap-4 border-b border-neutral-200 py-3 last:border-b-0 dark:border-neutral-700">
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

const DIRTY_BAR_MS = 320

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
  /** Remplace le sous-texte par défaut quand dirty (ex. résumé des changements). */
  summary?: string | null
}) {
  const { t } = useI18n()
  const open = dirty || Boolean(error)
  const isError = Boolean(error) && !dirty
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (open) {
      setMounted(true)
      const id = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setVisible(true))
      })
      return () => window.cancelAnimationFrame(id)
    }
    setVisible(false)
    const t = window.setTimeout(() => setMounted(false), DIRTY_BAR_MS)
    return () => window.clearTimeout(t)
  }, [open])

  if (!mounted) return null

  // Sticky en tête de page (pas en bas) : top-0 dans le scroll de <main>.
  return (
    <div
      className={cn(
        'sticky top-0 z-50 -mx-4 -mt-5 grid md:-mx-6 md:-mt-6 lg:-mx-8',
        'transition-[grid-template-rows,margin] ease-[var(--motion-ease-enter)]',
        'motion-reduce:transition-none',
        visible ? 'mb-5 grid-rows-[1fr]' : 'mb-0 grid-rows-[0fr]',
      )}
      style={{ transitionDuration: `${DIRTY_BAR_MS}ms` }}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            'border-b px-4 py-3 backdrop-blur-xl md:px-8',
            'transition-[opacity,transform] ease-[var(--motion-ease-enter)]',
            'motion-reduce:transition-none',
            visible ? 'translate-y-0 opacity-100' : '-translate-y-1.5 opacity-0',
            isError
              ? 'border-red-200/80 bg-red-50/90 dark:border-red-500/25 dark:bg-red-950/80'
              : 'border-surface-border bg-surface-2/90 shadow-pop',
          )}
          style={{ transitionDuration: `${DIRTY_BAR_MS}ms` }}
        >
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={cn(
                  'inline-flex size-7 shrink-0 items-center justify-center rounded-full',
                  isError
                    ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
                )}
              >
                <AlertTriangle className="size-3.5" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-body-md leading-5 tracking-tight',
                    isError
                      ? 'text-red-950 dark:text-red-50'
                      : 'text-neutral-900 dark:text-neutral-100',
                  )}
                >
                  {dirty ? t('settings.common.unsavedChanges') : t('common.error')}
                </p>
                {error || summary?.trim() ? (
                  <p
                    className={cn(
                      'text-label-sm',
                      isError
                        ? 'text-red-700/90 dark:text-red-200/80'
                        : 'text-neutral-500 dark:text-neutral-400',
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
              <Button
                variant="primary"
                size="sm"
                loading={saving}
                disabled={!dirty}
                onClick={onSave}
              >
                {t('common.save')}
              </Button>
            </div>
          </div>
        </div>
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

/** Warn on in-app navigation when dirty. */
export function useUnsavedGuard(dirty: boolean) {
  const { t } = useI18n()
  const blocker = useBlocker(dirty)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    const ok = window.confirm(t('settings.common.unsavedConfirm'))
    if (ok) blocker.proceed()
    else blocker.reset()
  }, [blocker, t])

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
