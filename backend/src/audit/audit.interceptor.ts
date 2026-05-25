import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import type { Request } from 'express'
import { tap } from 'rxjs/operators'
import type { Observable } from 'rxjs'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'

import { AuditService } from './audit.service'

function shortRef(id: string | null | undefined): string {
  if (!id) return ''
  return id.length > 12 ? `…${id.slice(-8)}` : id
}

function scrubSensitive(input: unknown): unknown {
  if (input == null) return input
  if (Array.isArray(input)) return input.slice(0, 20).map((v) => scrubSensitive(v))
  if (typeof input !== 'object') return input

  const obj = input as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = k.toLowerCase()
    if (
      key.includes('password') ||
      key.includes('token') ||
      key.includes('secret')
    ) {
      out[k] = '[redacted]'
    } else {
      out[k] = scrubSensitive(v)
    }
  }
  return out
}

function formatFrenchDateTime(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(d)
}

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  private buildDescription(params: {
    method: string
    routePath: string
    body: Record<string, unknown>
    entityId: string | null
    changedFields: string[]
  }): string {
    const { method, routePath, body, entityId, changedFields } = params
    if (routePath === '/users/admins' && method === 'POST') {
      return `Création administrateur: ${String(body.email || 'inconnu')}`
    }
    if (routePath === '/users/admins/:id' && method === 'PATCH') {
      const mail = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : ''
      const who = mail || (entityId ? `réf. ${shortRef(entityId)}` : 'inconnu')
      return `Mise à jour administrateur (${who}) — ${changedFields.join(', ') || 'profil'}`
    }
    if (routePath === '/users/admins/:id' && method === 'DELETE') {
      return `Suppression administrateur (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/users/:id/roles' && method === 'PATCH') {
      return `Mise à jour des rôles utilisateur (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/users/me/password' && method === 'PATCH') {
      return 'Modification de mot de passe personnel'
    }
    if (routePath === '/users/me/email' && method === 'PATCH') {
      return `Modification e-mail personnel (${String(body.email || '')})`
    }
    if (routePath === '/users/me/preferences' && method === 'PATCH') {
      return `Mise à jour préférences (${changedFields.join(', ') || 'aucun champ'})`
    }
    if (routePath === '/users/me/sessions/others' && method === 'DELETE') {
      return 'Révocation de toutes les autres sessions'
    }
    if (routePath === '/users/me/sessions/:sessionId' && method === 'DELETE') {
      return `Révocation d’une session (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/companies' && method === 'POST') {
      return `Création société: ${String(body.name || 'sans nom')}`
    }
    if (routePath === '/companies/:id' && method === 'PATCH') {
      return `Mise à jour société (réf. ${shortRef(entityId)}) — ${changedFields.join(', ') || 'profil'}`
    }
    if (routePath === '/companies/:id' && method === 'DELETE') {
      return `Suppression société (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/shopify/oauth/start' && method === 'POST') {
      return `Démarrage OAuth Shopify (${String(body.shopDomain || '')})`
    }
    if (routePath === '/shopify/stores/:id' && method === 'DELETE') {
      return `Désactivation boutique Shopify (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/shopify/cod-confirmations' && method === 'POST') {
      return `Confirmation · commande #${String(body.orderId ?? '')} → ${String(body.status || '')}`
    }
    if (routePath === '/pack-pick/:id/scheduled' && method === 'PATCH') {
      const date = formatFrenchDateTime(body.scheduledDeliveryAt)
      return date
        ? `Livraison planifiée au ${date} (réf. ${shortRef(entityId)})`
        : `Livraison planifiée (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/pack-pick/:id/out-for-delivery' && method === 'PATCH') {
      return `Livraison passée en cours (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/pack-pick/:id/delivered' && method === 'PATCH') {
      return `Livraison marquée livrée (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/pack-pick/:id/cancel' && method === 'PATCH') {
      const status = String(body.internalDeliveryStatus || '').trim()
      const reason = String(body.deliveryNotes || '').trim()
      const label = status === 'returned' ? 'Retour livraison' : 'Livraison annulée'
      return reason
        ? `${label} · ${reason.slice(0, 140)}`
        : `${label} (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/work-purchases' && method === 'POST') {
      const motive = String(body.motive || '').trim().slice(0, 120)
      const amt = body.amountTnd != null ? Number(body.amountTnd) : NaN
      const amtTxt = Number.isFinite(amt) ? `${amt} TND` : ''
      return [
        'Création achat interne',
        motive ? `« ${motive} »` : null,
        amtTxt || null,
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (routePath === '/work-purchases/:id' && method === 'PATCH') {
      return `Modification achat interne (réf. ${shortRef(entityId)})${changedFields.length ? ` · ${changedFields.join(', ')}` : ''}`
    }
    if (routePath === '/work-purchases/:id' && method === 'DELETE') {
      return `Suppression achat interne (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/inventory/items' && method === 'POST') {
      const sku = String(body.sku || '').trim()
      const name = String(body.name || '').trim().slice(0, 80)
      return ['Création article stock', sku ? `SKU ${sku}` : null, name ? `« ${name} »` : null]
        .filter(Boolean)
        .join(' · ')
    }
    if (routePath === '/inventory/items/:id' && method === 'PATCH') {
      return `Modification article stock (réf. ${shortRef(entityId)})${changedFields.length ? ` · ${changedFields.join(', ')}` : ''}`
    }
    if (routePath === '/inventory/items/:id' && method === 'DELETE') {
      return `Suppression article stock (réf. ${shortRef(entityId)})`
    }
    if (routePath === '/inventory/items/:id/transfer-to-fulfillment' && method === 'POST') {
      return `Transfert vers préparation · article ${shortRef(entityId)}`
    }
    if (routePath === '/inventory/items/:id/transfer-from-fulfillment' && method === 'POST') {
      return `Transfert depuis préparation · article ${shortRef(entityId)}`
    }
    if (routePath === '/app-settings/cod' && method === 'PATCH') {
      const parts: string[] = []
      const n = body.codMaxCallAttempts
      if (n !== undefined && n !== null) {
        const v = typeof n === 'number' && Number.isFinite(n) ? n : String(n)
        parts.push(`tentatives « Appelé » max. : ${v}`)
      }
      const markItems = body.codMarkMenuItems
      if (Array.isArray(markItems) && markItems.length > 0) {
        parts.push(
          `statuts menu Marquer (${markItems.length}) : ${markItems
            .map((r: { value?: string }) => String(r?.value ?? '').trim())
            .filter(Boolean)
            .join(', ')}`,
        )
      } else {
        const marks = body.codEnabledMarkStatuses
        if (Array.isArray(marks) && marks.length > 0) {
          parts.push(`statuts menu Marquer : ${marks.join(', ')}`)
        }
      }
      const disqualItems = body.codDisqualReasonItems
      if (Array.isArray(disqualItems) && disqualItems.length > 0) {
        parts.push(
          `motifs annulation (${disqualItems.length}) : ${disqualItems
            .map((r: { slug?: string }) => String(r?.slug ?? '').trim())
            .filter(Boolean)
            .join(', ')}`,
        )
      } else {
        const dq = body.codDisqualificationReasonSlugs
        if (Array.isArray(dq) && dq.length > 0) {
          parts.push(`motifs annulation : ${dq.join(', ')}`)
        }
      }
      return parts.length
        ? `Paramètre confirmation · ${parts.join(' · ')}`
        : `Paramètre confirmation`
    }
    if (routePath === '/app-settings/shopify-oauth' && method === 'PATCH') {
      const parts: string[] = []
      if (body.shopifyClientId !== undefined) parts.push('identifiant client Shopify')
      if (body.shopifyClientSecret !== undefined) parts.push('secret client Shopify')
      return parts.length
        ? `Paramètres Shopify OAuth · ${parts.join(' · ')}`
        : `Paramètres Shopify OAuth`
    }
    return changedFields.length
      ? `${method} ${routePath} (${changedFields.join(', ')})`
      : `${method} ${routePath}`
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle()

    const req = context.switchToHttp().getRequest<
      Request & { user?: JwtPayloadUser }
    >()
    const method = String(req.method || 'GET').toUpperCase()
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return next.handle()
    }

    const path = String(req.originalUrl || req.url || '')
    if (path.startsWith('/audit/')) return next.handle()
    if (path.startsWith('/auth/login')) return next.handle()

    const routePath = `${req.baseUrl || ''}${req.route?.path || req.path || ''}`
    const user = req.user
    if (!user?.sub) return next.handle()

    const entityType =
      routePath.split('/').filter(Boolean)[0]?.replace(/[^a-z0-9_-]/gi, '') ||
      null
    const entityId =
      (req.params?.id as string | undefined) ||
      (req.params?.sessionId as string | undefined) ||
      (typeof req.body?.orderId === 'number'
        ? String(req.body.orderId)
        : null)
    const body = scrubSensitive(req.body || {})
    const changedFields = Object.keys((body as Record<string, unknown>) || {})
      .filter((k) => !['shopDomain', 'orderId'].includes(k))
      .slice(0, 12)

    const action = `${method}_${entityType?.toUpperCase() || 'RESOURCE'}`
    const description = this.buildDescription({
      method,
      routePath,
      body: (body as Record<string, unknown>) || {},
      entityId,
      changedFields,
    })

    return next.handle().pipe(
      tap(() => {
        void this.audit.log({
          tenantId: user.tenantId ?? null,
          userId: user.sub,
          userEmail: user.email,
          action,
          description,
          method,
          path: routePath || path,
          entityType,
          entityId,
          metadata: {
            params: scrubSensitive(req.params || {}),
            body,
          },
        })
      }),
    )
  }
}
