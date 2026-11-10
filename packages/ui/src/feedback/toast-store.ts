export type ToastTone = 'success' | 'error' | 'warning' | 'info' | 'loading'

/** Lien d’action dans le toast (ex. « Voir les mouvements ») — ferme le toast au clic. */
export type ToastAction = { label: string; onClick: () => void }

export type ToastItem = {
  id: string
  tone: ToastTone
  message: string
  /** Dedup key — same key merges with ×N counter. */
  fingerprint: string
  count: number
  createdAt: number
  durationMs: number
  /** When tone is loading, resolve to this tone later via update. */
  sticky?: boolean
  action?: ToastAction
}

type Listener = () => void

const MAX_VISIBLE = 3
const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 3200,
  error: 5200,
  warning: 4200,
  info: 3600,
  loading: 0,
}

let seq = 0
let items: ToastItem[] = []
const listeners = new Set<Listener>()

function emit() {
  for (const l of listeners) l()
}

function fingerprintOf(tone: ToastTone, message: string) {
  return `${tone}::${message.trim()}`
}

export function getToasts(): ToastItem[] {
  return items
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export type PushToastInput = {
  tone: ToastTone
  message: string
  durationMs?: number
  id?: string
  sticky?: boolean
  action?: ToastAction
}

export function pushToast(input: PushToastInput): string {
  const fingerprint = fingerprintOf(input.tone, input.message)
  const existing = items.find((t) => t.fingerprint === fingerprint && t.tone !== 'loading')
  if (existing && input.tone !== 'loading') {
    items = items.map((t) =>
      t.id === existing.id ? { ...t, count: t.count + 1, createdAt: Date.now() } : t,
    )
    emit()
    return existing.id
  }

  const id = input.id ?? `t-${Date.now().toString(36)}-${++seq}`
  const next: ToastItem = {
    id,
    tone: input.tone,
    message: input.message,
    fingerprint,
    count: 1,
    createdAt: Date.now(),
    durationMs: input.durationMs ?? DEFAULT_DURATION[input.tone],
    sticky: input.sticky ?? input.tone === 'loading',
    action: input.action,
  }
  items = [next, ...items].slice(0, MAX_VISIBLE + 2)
  // Keep only MAX_VISIBLE non-sticky + allow loading
  if (items.length > MAX_VISIBLE) {
    const sticky = items.filter((t) => t.sticky || t.tone === 'loading')
    const rest = items.filter((t) => !(t.sticky || t.tone === 'loading'))
    items = [...sticky, ...rest].slice(0, MAX_VISIBLE)
  }
  emit()
  return id
}

export function updateToast(
  id: string,
  patch: Partial<Pick<ToastItem, 'tone' | 'message' | 'durationMs' | 'sticky'>>,
): void {
  items = items.map((t) => {
    if (t.id !== id) return t
    const tone = patch.tone ?? t.tone
    const message = patch.message ?? t.message
    return {
      ...t,
      ...patch,
      tone,
      message,
      fingerprint: fingerprintOf(tone, message),
      sticky: patch.sticky ?? (tone === 'loading'),
      durationMs: patch.durationMs ?? (tone === 'loading' ? 0 : DEFAULT_DURATION[tone]),
      createdAt: Date.now(),
    }
  })
  emit()
}

export function dismissToast(id: string): void {
  items = items.filter((t) => t.id !== id)
  emit()
}

export function clearToasts(): void {
  items = []
  emit()
}

type ToastOptions = { durationMs?: number; action?: ToastAction }

/** Imperative API used across apps. */
export const toast = {
  success: (message: string, opts?: ToastOptions) =>
    pushToast({ tone: 'success', message, ...opts }),
  error: (message: string, opts?: ToastOptions) => pushToast({ tone: 'error', message, ...opts }),
  warning: (message: string, opts?: ToastOptions) =>
    pushToast({ tone: 'warning', message, ...opts }),
  info: (message: string, opts?: ToastOptions) => pushToast({ tone: 'info', message, ...opts }),
  loading: (message: string) => pushToast({ tone: 'loading', message, sticky: true }),
  update: updateToast,
  dismiss: dismissToast,
  clear: clearToasts,
}
