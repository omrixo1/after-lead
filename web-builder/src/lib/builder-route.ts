import { setBuilderAccessToken } from '@/lib/builder-auth-token'

export type BuilderRoute = {
  websiteId: string
  pageId: string
  handoffId: string | null
  erpOrigin: string | null
  /** JWT ERP passé par le dashboard pour chargement API direct (origines différentes). */
  accessToken: string | null
}

/** Parse `#/builder/:websiteId/:pageId?handoff=…&erp=…&token=…` */
export function parseBuilderRoute(): BuilderRoute | null {
  const hash = window.location.hash.replace(/^#/, '')
  const path = hash || window.location.pathname

  const [pathPart, queryPart] = path.split('?')
  const match = pathPart.match(/\/builder\/([^/]+)\/([^/?#]+)/)
  if (!match) return null

  const params = new URLSearchParams(queryPart ?? '')
  const erpRaw = params.get('erp')
  const tokenRaw = params.get('token')

  return {
    websiteId: match[1],
    pageId: match[2],
    handoffId: params.get('handoff'),
    erpOrigin: erpRaw ? decodeURIComponent(erpRaw) : null,
    accessToken: tokenRaw ? decodeURIComponent(tokenRaw) : null,
  }
}

export function applyBuilderRouteAuth(): void {
  const route = parseBuilderRoute()
  if (route?.accessToken) {
    setBuilderAccessToken(route.accessToken)
  }
}

export function isBuilderRoute(): boolean {
  return parseBuilderRoute() != null
}

export function buildBuilderHash(
  websiteId: string,
  pageId: string,
  opts?: Partial<Pick<BuilderRoute, 'handoffId' | 'erpOrigin' | 'accessToken'>>,
): string {
  const route = parseBuilderRoute()
  const handoffId = opts?.handoffId ?? route?.handoffId
  const erpOrigin = opts?.erpOrigin ?? route?.erpOrigin
  const accessToken = opts?.accessToken ?? route?.accessToken
  const params = new URLSearchParams()
  if (handoffId) params.set('handoff', handoffId)
  if (erpOrigin) params.set('erp', encodeURIComponent(erpOrigin))
  if (accessToken) params.set('token', encodeURIComponent(accessToken))
  const qs = params.toString()
  return `#/builder/${websiteId}/${pageId}${qs ? `?${qs}` : ''}`
}

export function replaceBuilderRoute(websiteId: string, pageId: string): void {
  window.location.hash = buildBuilderHash(websiteId, pageId)
}
