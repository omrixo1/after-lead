import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AlertTriangle, Check, Loader2, X } from 'lucide-react'
import { useBlocker } from 'react-router-dom'

import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AnimatedToast } from '@afterlead/ui'

import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export { SettingsPageSkeleton } from './settings-page-skeleton'

/**
 * Shared settings visual system.
 * Neutral scale chosen for WCAG AA on both light cards and dark surfaces.
 */
export const sx = {
  // Largeur gérée par le layout Réglages (max-w-[1600px] centré).
  page: 'w-full pb-8',
  title: 'text-[20px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50',
  pageDesc: 'mt-1 text-[14px] leading-5 text-neutral-600 dark:text-neutral-300',
  sectionTitle: 'text-[15px] font-semibold leading-5 text-neutral-900 dark:text-neutral-50',
  sectionDesc: 'mt-1 text-[13px] font-normal leading-5 text-neutral-600 dark:text-neutral-300',
  label: 'text-[13px] font-medium text-neutral-800 dark:text-neutral-100',
  help: 'mt-1 text-[12px] font-normal leading-4 text-neutral-600 dark:text-neutral-300',
  card: cn(
    'rounded-xl border border-neutral-200 bg-white p-5 sm:p-6',
    'dark:border-neutral-700 dark:bg-neutral-900',
  ),
  control: cn(
    'h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-[13px] text-neutral-900 outline-none',
    'placeholder:text-neutral-400',
    'focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15',
    'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400',
    'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500',
    'dark:focus:border-neutral-400 dark:focus:ring-white/20',
    'dark:disabled:bg-neutral-900 dark:disabled:text-neutral-500',
  ),
  btnPrimary: cn(
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5',
    'bg-primary text-[13px] font-medium text-primary-foreground [&_svg]:text-white [&_svg]:opacity-100',
    'hover:opacity-90 disabled:opacity-50',
  ),
  btnSecondary: cn(
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5',
    'border border-neutral-200 bg-white text-[13px] font-medium text-neutral-800',
    'hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100',
    'dark:hover:bg-neutral-800',
  ),
} as const

export function SettingsSoonPill({ label }: { label?: string }) {
  const { t } = useI18n()
  const text = label ?? t('settings.common.soon')
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
      {text}
    </span>
  )
}

export function SettingsReadonlyBanner() {
  const { t } = useI18n()
  return (
    <div
      role="status"
      className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
    >
      {t('settings.common.readonly')}
    </div>
  )
}

export function SettingsPageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className={sx.title}>{title}</h1>
        {description ? <p className={sx.pageDesc}>{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

/** Two-column settings section card (≥1024px). */
export function SettingsSection({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn(sx.card, className)}>
      <div className="flex flex-col gap-5 lg:flex-row lg:gap-8">
        <div className="w-full shrink-0 lg:w-[280px]">
          <h2 className={sx.sectionTitle}>{title}</h2>
          {description ? <p className={sx.sectionDesc}>{description}</p> : null}
        </div>
        <div className="min-w-0 flex-1 space-y-0">{children}</div>
      </div>
    </section>
  )
}

export function SettingsField({
  label,
  help,
  children,
  className,
}: {
  label: string
  help?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('py-3 first:pt-0 last:pb-0', className)}>
      <label className="block">
        <span className={sx.label}>{label}</span>
        <div className="mt-1.5">{children}</div>
        {help ? <p className={sx.help}>{help}</p> : null}
      </label>
    </div>
  )
}

export function SettingsToggleRow({
  label,
  help,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string
  help: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-neutral-200 py-3.5 last:border-b-0 dark:border-neutral-700">
      <div className="min-w-0">
        <div className={sx.label}>{label}</div>
        <p className={sx.help}>{help}</p>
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

export function SettingsToast({
  message,
  tone = 'success',
  onDismiss,
}: {
  message: string
  tone?: 'success' | 'error'
  onDismiss?: () => void
}) {
  useEffect(() => {
    if (!message || !onDismiss) return
    const t = window.setTimeout(onDismiss, 3200)
    return () => window.clearTimeout(t)
  }, [message, onDismiss])

  return (
    <AnimatedToast
      toastKey={message || null}
      onDismiss={() => onDismiss?.()}
      className={cn(
        'fixed top-16 right-6 z-[60] flex max-w-sm items-start gap-2 rounded-lg border px-3.5 py-2.5 text-[13px] shadow-lg',
        tone === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/80 dark:text-emerald-100'
          : 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/80 dark:text-red-100',
      )}
    >
      <span role="status" className="flex min-w-0 items-start gap-2">
        {tone === 'success' ? <Check className="mt-0.5 size-4 shrink-0" /> : null}
        <span className="min-w-0 flex-1">{message}</span>
        {onDismiss ? (
          <button type="button" className="shrink-0 opacity-60 hover:opacity-100" onClick={onDismiss}>
            <X className="size-3.5" />
          </button>
        ) : null}
      </span>
    </AnimatedToast>
  )
}

const DIRTY_BAR_MS = 320

export function SettingsDirtyBar({
  dirty,
  saving,
  onCancel,
  onSave,
  error,
}: {
  dirty: boolean
  saving?: boolean
  onCancel: () => void
  onSave: () => void
  error?: string | null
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
        'transition-[grid-template-rows,margin] ease-[cubic-bezier(0.22,1,0.36,1)]',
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
            'transition-[opacity,transform] ease-[cubic-bezier(0.22,1,0.36,1)]',
            'motion-reduce:transition-none',
            visible ? 'translate-y-0 opacity-100' : '-translate-y-1.5 opacity-0',
            isError
              ? 'border-red-200/80 bg-red-50/90 dark:border-red-500/25 dark:bg-red-950/80'
              : 'border-neutral-200/80 bg-white/85 dark:border-white/[0.08] dark:bg-[#1a1a1a]/90',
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
                    'text-[13px] font-medium leading-5 tracking-tight',
                    isError
                      ? 'text-red-950 dark:text-red-50'
                      : 'text-neutral-900 dark:text-neutral-100',
                  )}
                >
                  {dirty ? t('settings.common.unsavedChanges') : t('common.error')}
                </p>
                <p
                  className={cn(
                    'text-[12px] leading-4',
                    isError
                      ? 'text-red-700/90 dark:text-red-200/80'
                      : 'text-neutral-500 dark:text-neutral-400',
                  )}
                >
                  {error
                    ? error
                    : t('settings.common.saveOrCancel')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={cn(sx.btnSecondary, 'h-8 px-3 text-[12px]')}
                disabled={saving}
                onClick={onCancel}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className={cn(
                  'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium text-white',
                  'bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50',
                  'dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white',
                )}
                disabled={saving || !dirty}
                onClick={onSave}
              >
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {t('common.save')}
              </button>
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
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null)
  const showSuccess = useCallback((message: string) => setToast({ message, tone: 'success' }), [])
  const showError = useCallback((message: string) => setToast({ message, tone: 'error' }), [])
  const dismiss = useCallback(() => setToast(null), [])
  return { toast, showSuccess, showError, dismiss }
}

/** Polished settings modal shell (header / body / footer). */
export function SettingsModalContent({
  children,
  className,
  size = 'md',
}: {
  children: ReactNode
  className?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  return (
    <DialogContent
      className={cn(
        'gap-0 overflow-hidden border-neutral-200 bg-white p-0 shadow-2xl dark:border-neutral-700 dark:bg-neutral-900',
        size === 'sm' && 'max-w-sm',
        size === 'md' && 'max-w-md',
        size === 'lg' && 'max-w-lg',
        size === 'xl' && 'max-w-2xl',
        className,
      )}
    >
      {children}
    </DialogContent>
  )
}

export function SettingsModalHeader({
  icon,
  title,
  description,
  tone = 'default',
}: {
  icon?: ReactNode
  title: string
  description?: string
  tone?: 'default' | 'warning' | 'danger'
}) {
  const { t } = useI18n()
  const iconWrap =
    tone === 'danger'
      ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
      : tone === 'warning'
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
        : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'

  return (
    <DialogHeader className="relative gap-0 border-b border-neutral-200 px-5 py-4 pe-12 text-left dark:border-neutral-700 sm:px-6 sm:py-5">
      <div className="flex items-start gap-3">
        {icon ? (
          <span
            className={cn(
              'inline-flex size-10 shrink-0 items-center justify-center rounded-xl',
              iconWrap,
            )}
          >
            {icon}
          </span>
        ) : null}
        <div className="min-w-0 space-y-1">
          <DialogTitle className="text-[17px] font-semibold leading-6 tracking-tight text-neutral-900 dark:text-neutral-50">
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription className="text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
              {description}
            </DialogDescription>
          ) : null}
        </div>
      </div>
      <DialogClose
        type="button"
        className="absolute end-3 top-3 inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
        aria-label={t('common.close')}
      >
        <X className="size-4" />
      </DialogClose>
    </DialogHeader>
  )
}

export function SettingsModalBody({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5', className)}>
      {children}
    </div>
  )
}

export function SettingsModalFooter({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <DialogFooter
      className={cn(
        'gap-2 border-t border-neutral-200 bg-neutral-50/80 px-5 py-3.5 dark:border-neutral-700 dark:bg-neutral-950/50 sm:px-6',
        className,
      )}
    >
      {children}
    </DialogFooter>
  )
}

/** Selectable option row for confirm dialogs. */
export function SettingsChoiceCard({
  selected,
  onSelect,
  title,
  description,
  tone = 'default',
}: {
  selected: boolean
  onSelect: () => void
  title: string
  description: string
  tone?: 'default' | 'danger'
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl border p-3.5 text-start transition-colors',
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
              : 'border-primary bg-primary text-white'
            : 'border-neutral-300 dark:border-neutral-500',
        )}
      >
        {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            'block text-[13px] font-semibold',
            tone === 'danger' && selected
              ? 'text-red-800 dark:text-red-200'
              : 'text-neutral-900 dark:text-neutral-50',
          )}
        >
          {title}
        </span>
        <span
          className={cn(
            'mt-0.5 block text-[12px] leading-4',
            tone === 'danger'
              ? 'text-red-700/80 dark:text-red-300/80'
              : 'text-neutral-600 dark:text-neutral-300',
          )}
        >
          {description}
        </span>
      </span>
    </button>
  )
}
