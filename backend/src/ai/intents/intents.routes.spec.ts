import { readFileSync } from 'fs'
import { join } from 'path'

import { listIntents, loadIntentLibrary } from './intents.matcher'
import { resetIntentLibraryCache } from './intents.library'

/**
 * Known in-app route bases (from merchant-app/src/router.tsx + settings/finance/analytics).
 * Paths in the intents JSON must resolve to one of these (ignore ?query #hash).
 */
const KNOWN_APP_ROUTES = new Set([
  '/app',
  '/app/ai',
  '/app/pos',
  '/app/pos/encaisser',
  '/app/pos/ventes',
  '/app/pos/produits',
  '/app/pos/reglages',
  '/app/orders',
  '/app/orders/confirmation',
  '/app/orders/mes-points',
  '/app/orders/supervision',
  '/app/orders/returns',
  '/app/orders/expedition',
  '/app/products',
  '/app/products/inventory',
  '/app/products/approvisionnement/fournisseurs',
  '/app/products/approvisionnement/bons-de-commande',
  '/app/products/approvisionnement/receptions',
  '/app/products/movements',
  '/app/products/stock-sync',
  '/app/products/categories',
  '/app/products/locations',
  '/app/products/catalog-sync',
  '/app/analytics',
  '/app/analytics/commandes',
  '/app/analytics/produits',
  '/app/analytics/agents',
  '/app/analytics/equipes',
  '/app/analytics/confirmations',
  '/app/analytics/presence',
  '/app/analytics/livraison',
  '/app/finance',
  '/app/finance/vue-ensemble',
  '/app/finance/encaissements',
  '/app/finance/depenses',
  '/app/finance/salaires',
  '/app/finance/fournisseurs-a-payer',
  '/app/finance/achats',
  '/app/finance/rapports',
  '/app/settings/profil',
  '/app/settings/entreprise',
  '/app/settings/canaux',
  '/app/settings/canaux/canaux-vente',
  '/app/settings/integrations',
  '/app/settings/integrations/connexions',
  '/app/settings/users',
  '/app/settings/teams',
  '/app/settings/presence',
  '/app/settings/assistant-ia',
  '/app/settings/workflow',
  '/app/settings/workflow/regles-stock',
  '/app/settings/workflow/transporteurs',
  '/app/settings/workflow/creation',
  '/app/settings/confirmation',
  '/app/settings/confirmation/horaires',
  '/app/settings/confirmation/file',
  '/app/settings/confirmation/resultats',
  '/app/settings/confirmation/priorisation',
  '/app/settings/confirmation/points',
  '/app/settings/inventaire',
  '/app/settings/inventaire/source',
  '/app/settings/inventaire/regles-stock',
  '/app/settings/inventaire/alertes',
  '/app/settings/inventaire/entrepot',
  '/app/settings/inventaire/codes-emplacements',
  '/app/settings/apparence',
  '/app/settings/modules',
  '/app/settings/notifications',
  '/app/settings/securite',
  '/app/settings/livraison',
])

function extractRouterPaths(routerSrc: string): Set<string> {
  const found = new Set<string>()
  const re = /path:\s*['`]([^'`]+)['`]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(routerSrc))) {
    const p = m[1]
    if (p.startsWith('/app')) found.add(p.replace(/\/:[^/]+/g, ''))
    if (p === 'ai' || p.startsWith('ai/')) found.add(`/app/${p}`)
  }
  // nested relative under /app
  return found
}

describe('AI intent link paths vs router', () => {
  beforeAll(() => {
    resetIntentLibraryCache()
    loadIntentLibrary()
  })

  it('every intent link path exists in the real app router', () => {
    const routerPath = join(
      __dirname,
      '../../../../merchant-app/src/router.tsx',
    )
    let routerPaths = new Set<string>()
    try {
      routerPaths = extractRouterPaths(readFileSync(routerPath, 'utf8'))
    } catch {
      // CI may run backend-only; fall back to curated set
      routerPaths = KNOWN_APP_ROUTES
    }

    const allowed = new Set([...KNOWN_APP_ROUTES, ...routerPaths])
    const bad: string[] = []
    for (const intent of listIntents()) {
      for (const link of intent.links ?? []) {
        const base = link.path.split('#')[0].split('?')[0]
        if (!allowed.has(base)) {
          // allow dynamic prefixes
          const ok = [...allowed].some(
            (a) => base === a || base.startsWith(`${a}/`),
          )
          if (!ok) bad.push(`${intent.id}: ${link.path}`)
        }
      }
    }
    expect(bad).toEqual([])
  })
})
