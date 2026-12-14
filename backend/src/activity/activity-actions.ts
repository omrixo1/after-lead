/** Codes d’action stables + catégories UI. */

export const ACTIVITY_CATEGORIES = [
  'orders',
  'confirmation',
  'stock',
  'lots',
  'finance',
  'users',
  'settings',
  'integrations',
  'auth',
  'export',
] as const

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]

export function categoryForAction(action: string): ActivityCategory {
  const a = action.toLowerCase()
  if (a.startsWith('order.') || a.startsWith('orders.')) return 'orders'
  if (a.startsWith('confirmation.') || a.includes('call_queue')) return 'confirmation'
  if (a.startsWith('stock.') || a.startsWith('inventory.') || a.startsWith('wms.')) return 'stock'
  if (a.startsWith('lot.') || a.startsWith('shipment.') || a.startsWith('manifest.')) return 'lots'
  if (a.startsWith('finance.') || a.startsWith('payroll.') || a.startsWith('pos.')) return 'finance'
  if (a.startsWith('user.') || a.startsWith('team.') || a.startsWith('workspace.') || a.startsWith('account.'))
    return 'users'
  if (a.startsWith('settings.') || a.startsWith('company.')) return 'settings'
  if (a.startsWith('integration.') || a.startsWith('app.') || a.startsWith('channel.'))
    return 'integrations'
  if (a.startsWith('auth.') || a.startsWith('login')) return 'auth'
  if (a.startsWith('export.')) return 'export'
  return 'orders'
}

/** Actions de référence (documentation + i18n keys activity.action.*). */
export const ACTIVITY_ACTION_CODES = [
  'order.status_changed',
  'order.cancelled',
  'order.lines_updated',
  'order.created',
  'order.label_printed',
  'order.timeline_note',
  'shipping.label_scan',
  'stock.adjusted',
  'lot.closed',
  'lot.created',
  'lot.attach',
  'settings.confirmation.updated',
  'settings.shipping.updated',
  'user.invited',
  'user.role_changed',
  'integration.connected',
  'auth.login',
  'auth.login_failed',
  'export.created',
  'activity.retention.purged',
] as const
