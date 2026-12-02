import { EMPTY_CAPABILITIES, type AppCatalogMeta } from './app-adapter.interface'

/**
 * Vue « Réglages → Intégrations » du registre : catégories d’interface,
 * entrées annoncées (bientôt), statuts unifiés et garde de suppression.
 * Le catalogue reste généré depuis le registre providers/carriers —
 * aucune liste de marques codée en dur côté interface.
 */

export type IntegrationUiCategory =
  | 'boutiques'
  | 'livraison'
  | 'fulfillment'
  | 'messagerie'
  | 'outils'

export type IntegrationStatus = 'connected' | 'action_required' | 'pending' | 'disconnected'

export type IntegrationCatalogEntry = AppCatalogMeta & {
  uiCategory: IntegrationUiCategory
  connectedCount: number
}

/** Catégorie d’interface d’une entrée du registre. */
export function uiCategoryOf(meta: {
  category: string
  section?: string
  group?: string
}): IntegrationUiCategory {
  if (meta.category === 'messaging') return 'messagerie'
  if (meta.category === 'sheet' || meta.category === 'tool') return 'outils'
  if (meta.category === 'carrier' || meta.group === 'carrier') return 'livraison'
  if (meta.section === 'fulfillment' || meta.category === 'fulfillment') return 'fulfillment'
  return 'boutiques'
}

function soon(
  key: string,
  displayName: string,
  category: string,
  description: string,
  setupSteps: Array<{ title: string; body: string }>,
): AppCatalogMeta {
  return {
    key,
    displayName,
    logo: '',
    category: category as AppCatalogMeta['category'],
    section: category === 'carrier' || category === 'fulfillment' ? 'fulfillment' : 'store',
    group: category === 'carrier' ? 'carrier' : 'channel',
    authType: 'api_key',
    description,
    comingSoon: true,
    capabilities: EMPTY_CAPABILITIES,
    setupSteps,
  } as AppCatalogMeta
}

/** Intégrations annoncées, pas encore branchées au registre technique. */
export function extraCatalogEntries(): AppCatalogMeta[] {
  return [
    soon(
      'youcan',
      'YouCan',
      'store',
      'Boutique YouCan : commandes et produits synchronisés automatiquement.',
      [
        { title: 'Créez votre boutique YouCan', body: 'Votre boutique doit être active et publique.' },
        { title: 'Connectez le compte', body: 'La connexion par clé API arrivera bientôt ici.' },
      ],
    ),
    soon(
      'whatsapp',
      'WhatsApp',
      'messaging',
      'Envoyez confirmations et suivis de livraison sur WhatsApp.',
      [
        { title: 'Numéro WhatsApp Business', body: 'Un numéro dédié à votre marque est requis.' },
        { title: 'Connexion Meta', body: 'L’autorisation se fera via votre compte Meta Business.' },
      ],
    ),
    soon(
      'sms',
      'SMS',
      'messaging',
      'Messages de confirmation et de suivi par SMS (Tunisie).',
      [
        { title: 'Compte expéditeur', body: 'Choisissez un nom d’expéditeur pour vos messages.' },
        { title: 'Crédit SMS', body: 'Les envois seront facturés à l’usage.' },
      ],
    ),
    soon(
      'google_sheets',
      'Google Sheets',
      'sheet',
      'Exportez commandes et stocks vers un tableau Google Sheets.',
      [
        { title: 'Compte Google', body: 'Autorisez l’accès au classeur de votre choix.' },
        { title: 'Choisissez les données', body: 'Commandes, produits ou niveaux de stock.' },
      ],
    ),
  ]
}

/**
 * One vocabulary for list / card / detail:
 * Connecté | Action requise | Non connecté (pending maps to Non connecté in UI).
 */
export function unifiedStatus(
  raw: string,
  authFailureCount = 0,
  lastError?: string | null,
): IntegrationStatus {
  switch (raw) {
    case 'CONNECTED':
      if (authFailureCount >= 3) return 'action_required'
      // Stale sync / network error while status still CONNECTED.
      if (typeof lastError === 'string' && lastError.trim()) return 'action_required'
      return 'connected'
    case 'ERROR':
    case 'MISSING_CREDENTIALS':
      return 'action_required'
    case 'DISCONNECTED':
    case 'INACTIVE':
      return 'disconnected'
    default:
      return 'pending'
  }
}

/** One-line reason under « Action requise ». */
export function actionRequiredReason(
  opts: {
    rawStatus?: string | null
    lastError?: string | null
    authFailureCount?: number
    missingCredentials?: boolean
  },
): 'missing_api_key' | 'token_expired' | 'sync_error' | null {
  if (opts.missingCredentials || opts.rawStatus === 'MISSING_CREDENTIALS') return 'missing_api_key'
  if ((opts.authFailureCount ?? 0) >= 3 || /token|auth|401|unauthorized|jeté|jeton|expired/i.test(opts.lastError ?? '')) {
    return 'token_expired'
  }
  if (opts.lastError?.trim() || opts.rawStatus === 'ERROR') return 'sync_error'
  return null
}

/**
 * Étapes de guide par défaut quand le provider n’en déclare pas :
 * dérivées du mode d’authentification et de la famille du registre.
 */
export function defaultSetupSteps(meta: AppCatalogMeta): Array<{ title: string; body: string }> {
  if (meta.setupSteps && meta.setupSteps.length > 0) return meta.setupSteps
  const category = uiCategoryOf(meta)
  if (category === 'livraison' || category === 'fulfillment') {
    return [
      {
        title: 'Créez ou récupérez votre compte',
        body: 'Vos identifiants auprès du livreur ou du centre de fulfillment.',
      },
      {
        title: 'Connectez le compte',
        body: 'Renseignez la clé fournie : elle est chiffrée et uniquement utilisée pour vos expéditions.',
      },
      {
        title: 'Réglez le métier dans Livraison',
        body: 'Livreur par défaut, entrepôt rattaché et correspondance des étapes se règlent dans Réglages → Livraison.',
      },
    ]
  }
  if (meta.authType === 'api_key') {
    return [
      {
        title: 'Récupérez votre clé API',
        body: 'Depuis l’administration de votre boutique, créez une clé avec accès aux commandes et produits.',
      },
      {
        title: 'Connectez le compte',
        body: 'Collez la clé ici : elle est chiffrée et utilisée uniquement pour la synchronisation.',
      },
      {
        title: 'Vérifiez la première synchronisation',
        body: 'Testez la connexion depuis Réglages → Intégrations → Connexions.',
      },
    ]
  }
  return [
    {
      title: 'Connectez votre compte',
      body: 'Cliquez sur « Connecter » : l’autorisation se fait de façon sécurisée chez le fournisseur.',
    },
    {
      title: 'Vérifiez la synchronisation',
      body: 'Commandes et produits arrivent automatiquement ; testez à tout moment depuis l’onglet Connexions.',
    },
    {
      title: 'Réglez le métier dans Canaux',
      body: 'Le canal de vente, son étape d’arrivée et ses options vivent dans Réglages → Canaux.',
      },
  ]
}

/** Construit le catalogue Intégrations : registre + annoncées + compteurs. */
export function buildIntegrationsCatalog(
  registryEntries: AppCatalogMeta[],
  connectedCounts: Map<string, number>,
): IntegrationCatalogEntry[] {
  const byKey = new Map<string, AppCatalogMeta>()
  for (const entry of [...registryEntries, ...extraCatalogEntries()]) {
    if (!byKey.has(entry.key)) byKey.set(entry.key, entry)
  }
  return [...byKey.values()].map((entry) => ({
    ...entry,
    uiCategory: uiCategoryOf(entry),
    connectedCount: connectedCounts.get(entry.key) ?? 0,
    setupSteps: defaultSetupSteps(entry),
  }))
}

export type ConnectionUsage = {
  salesChannels: Array<{ id: string; name: string }>
  ordersCount: number
}

/**
 * Garde de suppression (même esprit que les canaux) : une connexion
 * utilisée par un canal de vente ou portant des commandes ne se
 * supprime pas sans confirmation explicite — on explique, on propose.
 */
export function disconnectBlock(usage: ConnectionUsage): string | null {
  const parts: string[] = []
  if (usage.salesChannels.length > 0) {
    parts.push(
      `utilisée par le canal « ${usage.salesChannels.map((c) => c.name).join(' », « ')} »`,
    )
  }
  if (usage.ordersCount > 0) {
    parts.push(`${usage.ordersCount} commande(s) y sont rattachées`)
  }
  if (parts.length === 0) return null
  return `Cette connexion est ${parts.join(' et ')}. La déconnecter arrêtera la synchronisation ; les données déjà importées sont conservées.`
}
