import type { MessageKey } from '@/lib/i18n'
import type { IntegrationStatus } from '@/lib/integrations-api'

/** Shared vocabulary: Connecté · Action requise · Non connecté. */
export type ConnectionDisplayStatus = 'connected' | 'action_required' | 'disconnected'

export type ActionRequiredReason = 'missing_api_key' | 'sync_error' | 'token_expired'

const STATUS_LABEL: Record<ConnectionDisplayStatus, MessageKey> = {
  connected: 'settings.integrations.status.connected',
  action_required: 'settings.integrations.status.action_required',
  disconnected: 'settings.integrations.notConnectedBadge',
}

const REASON_LABEL: Record<ActionRequiredReason, MessageKey> = {
  missing_api_key: 'settings.integrations.reason.missingApiKey',
  sync_error: 'settings.integrations.reason.syncError',
  token_expired: 'settings.integrations.reason.tokenExpired',
}

/** Map IntegrationStatus (incl. pending) onto the three UI statuses. */
export function toDisplayStatus(status: IntegrationStatus | ConnectionDisplayStatus): ConnectionDisplayStatus {
  if (status === 'connected') return 'connected'
  if (status === 'action_required') return 'action_required'
  return 'disconnected'
}

export function connectionStatusLabelKey(status: ConnectionDisplayStatus): MessageKey {
  return STATUS_LABEL[status]
}

export function actionRequiredReasonLabelKey(reason: ActionRequiredReason): MessageKey {
  return REASON_LABEL[reason]
}

/** True when the shop credentials cannot be decrypted — must reconnect (not « réseau »). */
export function isCredentialsReconnectError(lastError?: string | null): boolean {
  const err = (lastError ?? '').toLowerCase()
  return /identifiants illisibles|credentials unreadable|credentialsReconnect|à reconnecter|reconnexion requise/i.test(err)
}

/** Infer the one-line reason under Action requise. */
export function inferActionRequiredReason(opts: {
  lastError?: string | null
  authFailureCount?: number
  missingCredentials?: boolean
  rawStatus?: string | null
}): ActionRequiredReason | null {
  // Missing API key is « Non connecté » on Livreurs/Intigo — callers pass disconnected.
  // Keep this for legacy surfaces that still pass action_required + missingCredentials.
  if (opts.missingCredentials || opts.rawStatus === 'MISSING_CREDENTIALS') return 'missing_api_key'
  const err = opts.lastError ?? ''
  if (isCredentialsReconnectError(err)) return 'token_expired'
  if ((opts.authFailureCount ?? 0) >= 3 || /token|auth|401|unauthorized|jeté|jeton|expired/i.test(err)) {
    return 'token_expired'
  }
  if (err.trim() || opts.rawStatus === 'ERROR') return 'sync_error'
  return null
}

/** « Action requise · Erreur de synchronisation » */
export function formatActionRequiredLine(
  t: (key: MessageKey) => string,
  reason: ActionRequiredReason | null,
): string {
  const base = t(STATUS_LABEL.action_required)
  if (!reason) return base
  return `${base} · ${t(REASON_LABEL[reason])}`
}
