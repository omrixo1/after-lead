import type { AuditLogRow } from '@/lib/audit-api'

/** Libellé métier pour la méthode HTTP (pas POST/PATCH techniques). */
export function auditHttpMethodFriendlyLabel(method: string): string {
  switch (method.toUpperCase()) {
    case 'POST':
      return 'Ajout'
    case 'PATCH':
      return 'Modification'
    case 'PUT':
      return 'Mise à jour'
    case 'DELETE':
      return 'Suppression'
    default:
      return method.toUpperCase()
  }
}

/** Libellé utilisateur : nom du profil si présent, sinon e-mail, sinon « Système ». */
export function auditUserDisplayLabel(row: Pick<AuditLogRow, 'userFullName' | 'userEmail'>): string {
  const name = row.userFullName?.trim()
  if (name) return name
  const mail = row.userEmail?.trim()
  if (mail) return mail
  return 'Système'
}

function formatAuditDateTime(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(d)
}

/** Tronque un UUID ou long id pour l’affichage lisible (référence courte). */
export function shortEntityRef(id: string): string {
  const t = id.trim()
  if (t.length <= 14) return t
  return `…${t.slice(-10)}`
}

/** Corrige aussi les anciens logs techniques déjà stockés avant l'ajout des libellés métier. */
export function auditDescriptionDisplay(row: AuditLogRow): string {
  const body =
    row.metadata && typeof row.metadata === 'object'
      ? (row.metadata as Record<string, unknown>).body
      : null
  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const ref = row.entityId?.trim() ? ` (réf. ${shortEntityRef(row.entityId)})` : ''

  if (row.path === '/pack-pick/:id/scheduled' && row.method === 'PATCH') {
    const date = formatAuditDateTime(b.scheduledDeliveryAt)
    return date ? `Livraison planifiée au ${date}${ref}` : `Livraison planifiée${ref}`
  }
  if (row.path === '/pack-pick/:id/out-for-delivery' && row.method === 'PATCH') {
    return `Livraison passée en cours${ref}`
  }
  if (row.path === '/pack-pick/:id/delivered' && row.method === 'PATCH') {
    return `Livraison marquée livrée${ref}`
  }
  if (row.path === '/pack-pick/:id/cancel' && row.method === 'PATCH') {
    const status = typeof b.internalDeliveryStatus === 'string' ? b.internalDeliveryStatus : ''
    const reason = typeof b.deliveryNotes === 'string' ? b.deliveryNotes.trim() : ''
    const label = status === 'returned' ? 'Retour livraison' : 'Livraison annulée'
    return reason ? `${label} · ${reason}` : `${label}${ref}`
  }

  return row.description
}

const ROUTE_MODULE_LABELS: Array<{ test: (path: string) => boolean; label: string }> = [
  { test: (p) => p === '/auth/login', label: 'Connexion' },
  { test: (p) => p.startsWith('/users/me'), label: 'Mon compte' },
  { test: (p) => p === '/users/admins' || p.startsWith('/users/admins/'), label: 'Administrateurs' },
  { test: (p) => p.includes('/roles'), label: 'Rôles & accès' },
  { test: (p) => p.startsWith('/companies'), label: 'Sociétés' },
  { test: (p) => p.startsWith('/shopify/oauth'), label: 'Shopify · liaison boutique' },
  { test: (p) => p.startsWith('/shopify/stores'), label: 'Shopify · boutiques' },
  { test: (p) => p.startsWith('/shopify/orders'), label: 'Shopify · commandes' },
  { test: (p) => p.startsWith('/shopify/cod-confirmations') || p.startsWith('/orders/cod-confirmations') || p.startsWith('/orders/cod-orders-page'), label: 'Shopify · confirmation' },
  { test: (p) => p.startsWith('/inventory/items'), label: 'Stock · articles' },
  { test: (p) => p.startsWith('/work-purchases'), label: 'Achats internes' },
  { test: (p) => p.startsWith('/app-settings'), label: 'Paramètres application' },
  { test: (p) => p.startsWith('/audit/'), label: 'Journal d’audit' },
]

export function auditModuleLabel(routePath: string): string {
  const path = routePath.split('?')[0] ?? routePath
  for (const { test, label } of ROUTE_MODULE_LABELS) {
    if (test(path)) return label
  }
  const seg = path.split('/').filter(Boolean)[0]
  if (!seg) return routePath || '—'
  return seg.charAt(0).toUpperCase() + seg.slice(1).replace(/-/g, ' ')
}

const ENTITY_AREA: Record<string, string> = {
  auth: 'Session',
  users: 'Compte utilisateur',
  companies: 'Société',
  shopify: 'Shopify',
  inventory: 'Article stock',
  'work-purchases': 'Fiche achat interne',
  'app-settings': 'Réglage application',
  audit: 'Audit',
}

/** Filtre « domaine » aligné sur `AuditLog.entityType` (premier segment de route côté journal). */
export const AUDIT_ENTITY_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'Tous les modules' },
  { value: '__null__', label: 'Non classé' },
  { value: 'auth', label: 'Authentification' },
  { value: 'users', label: 'Utilisateurs' },
  { value: 'companies', label: 'Sociétés' },
  { value: 'shopify', label: 'Shopify' },
  { value: 'inventory', label: 'Stock' },
  { value: 'work-purchases', label: 'Achats internes' },
  { value: 'app-settings', label: 'Paramètres app' },
  { value: 'audit', label: 'Journal (méta)' },
]

function pickMetaStrings(meta: unknown, row: AuditLogRow): string[] {
  if (meta == null || typeof meta !== 'object') return []
  const m = meta as Record<string, unknown>
  const out: string[] = []

  if (typeof m.ip === 'string' && m.ip.trim()) {
    if (row.path !== '/auth/login') {
      out.push(`IP ${m.ip.trim()}`)
    }
  }

  const params = m.params
  if (params && typeof params === 'object') {
    const p = params as Record<string, unknown>
    if (typeof p.sessionId === 'string' && p.sessionId.trim()) {
      out.push(`session ${shortEntityRef(p.sessionId.trim())}`)
    }
  }

  const body = m.body
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>
    if (typeof b.shopDomain === 'string' && b.shopDomain.trim()) {
      out.push(`boutique ${b.shopDomain.trim()}`)
    }
    if (typeof b.email === 'string' && b.email.trim()) {
      out.push(b.email.trim())
    }
    if (typeof b.name === 'string' && b.name.trim()) {
      out.push(`« ${b.name.trim()} »`)
    }
    if (typeof b.motive === 'string' && b.motive.trim()) {
      const mo = b.motive.trim()
      out.push(`motif « ${mo.length > 48 ? `${mo.slice(0, 48)}…` : mo} »`)
    }
    if (typeof b.amountTnd === 'number' && Number.isFinite(b.amountTnd)) {
      out.push(`${b.amountTnd} TND`)
    }
    if (typeof b.codMaxCallAttempts === 'number' && Number.isFinite(b.codMaxCallAttempts)) {
      out.push(`max. appels « Appelé » : ${b.codMaxCallAttempts}`)
    }
    if (typeof b.status === 'string' && b.status.trim()) {
      out.push(`statut ${b.status.trim()}`)
    }
    if (typeof b.orderId === 'number' && Number.isFinite(b.orderId)) {
      out.push(`commande #${b.orderId}`)
    }
  }

  return out
}

/** Ligne de contexte sous le module : type métier, référence courte, indices métadonnées. */
export function auditContextLine(row: AuditLogRow): string {
  const bits: string[] = []

  const area = row.entityType ? ENTITY_AREA[row.entityType] ?? row.entityType : null
  if (area && row.entityType !== 'auth') {
    bits.push(area)
  }

  if (row.entityId?.trim()) {
    const id = row.entityId.trim()
    if (row.entityType === 'auth') {
      bits.push(`session ${shortEntityRef(id)}`)
    } else {
      bits.push(`réf. ${shortEntityRef(id)}`)
    }
  }

  const fromMeta = pickMetaStrings(row.metadata, row)
  for (const s of fromMeta) {
    if (!bits.some((b) => b.includes(s) || s.includes(b))) bits.push(s)
  }

  return bits.length > 0 ? bits.join(' · ') : '—'
}
