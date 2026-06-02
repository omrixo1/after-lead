import type { Locale } from './types'

import {
  API_DOCS_ORDER_FULL,
  API_DOCS_ORDER_MINIMAL,
  API_DOCS_PRODUCTS_RESPONSE,
  SIGN_SNIPPET_LANGS,
  type SignSnippetLang,
} from '../api-docs-snippets'

export type SchemaField = {
  name: string
  type: string
  required: boolean
  description: string
}

export type ApiErrorDoc = {
  http: number
  code: string
  message: string
}

export type ApiDocsDictionary = {
  metaTitle: string
  metaDescription: string
  badge: string
  title: string
  subtitle: string
  baseUrlLabel: string
  keysCta: string
  nav: {
    label: string
    overview: string
    formats: string
    auth: string
    orders: string
    products: string
    errors: string
    limits: string
  }
  overview: { title: string; body: string; bullets: string[] }
  formats: {
    title: string
    body: string
    contentType: string
    encoding: string
    dates: string
    errors: string
  }
  auth: {
    title: string
    body: string
    headers: { name: string; desc: string }[]
    payloadTitle: string
    payloadFormula: string
    examplesTitle: string
    langLabels: Record<SignSnippetLang, string>
    steps: string[]
  }
  orders: {
    title: string
    body: string
    parametersTitle: string
    aliasesNote: string
    parameters: SchemaField[]
    minimalTitle: string
    fullTitle: string
    legacyTitle: string
    statusTitle: string
    statuses: string[]
    responseTitle: string
  }
  products: {
    title: string
    body: string
    fieldsTitle: string
    responseTitle: string
    fields: SchemaField[]
  }
  errors: {
    title: string
    body: string
    shapeTitle: string
    shapeNote: string
    tableLabels: { http: string; code: string; message: string }
    codes: ApiErrorDoc[]
  }
  limits: { title: string; items: string[] }
  schemaTable: { field: string; type: string; required: string; requiredYes: string; requiredNo: string; description: string }
  methodPost: string
  copy: string
  copied: string
}

const ORDER_PARAMETERS_FR: SchemaField[] = [
  { name: 'external_order_id', type: 'string', required: true, description: 'Référence commande dans votre système (alias : id)' },
  { name: 'address', type: 'object', required: true, description: 'Adresse destinataire (alias : shippingAddress) — champs ci-dessous' },
  { name: 'address.name', type: 'string', required: true, description: 'Nom complet du destinataire' },
  { name: 'address.phone1', type: 'string', required: true, description: 'Téléphone principal (CRM / COD / livraison)' },
  { name: 'address.phone2', type: 'string', required: false, description: 'Téléphone secondaire' },
  { name: 'address.address1', type: 'string', required: true, description: 'Adresse ligne 1' },
  { name: 'address.address2', type: 'string', required: false, description: 'Adresse ligne 2' },
  { name: 'address.division_1', type: 'string', required: false, description: 'Gouvernorat / région (nom exact si vous utilisez un référentiel divisions)' },
  { name: 'address.division_2', type: 'string', required: false, description: 'Ville / délégation (alias mappé sur city en interne)' },
  { name: 'address.country', type: 'string', required: true, description: 'Code pays ISO-2 (ex. TN, DZ, MA)' },
  { name: 'items', type: 'array', required: true, description: 'Lignes commande (alias : lineItems) — au moins un élément' },
  { name: 'items[].id', type: 'string', required: true, description: 'ID variante côté boutique (POST /connect/v1/products → sourceVariantId)' },
  { name: 'items[].quantity', type: 'integer', required: false, description: 'Quantité (défaut : 1)' },
  { name: 'items[].total_price', type: 'number', required: false, description: 'Total ligne ; sinon prix catalogue × quantité' },
  { name: 'items[].name', type: 'string', required: false, description: 'Libellé si pas de mapping catalogue (défaut : Article)' },
  { name: 'items[].sku', type: 'string', required: false, description: 'SKU (mapping inventaire)' },
  { name: 'shipping_total', type: 'number', required: false, description: 'Frais de port facturés au client (défaut : 0)' },
  { name: 'is_cod', type: 'boolean', required: false, description: 'Paiement à la livraison (alias : isCod)' },
  { name: 'auto_fulfill', type: 'boolean', required: false, description: 'Expédition directe sans brouillon (défaut : false) — conservé sur la commande' },
  { name: 'with_confirmation', type: 'boolean', required: false, description: 'Confirmation téléphonique avant expédition (défaut : false)' },
  { name: 'store_name', type: 'string', required: false, description: 'Nom de la boutique source (suivi interne)' },
  { name: 'external_order_url', type: 'string', required: false, description: 'URL de la commande dans votre back-office' },
  { name: 'status', type: 'string', required: false, description: 'OPEN, PENDING, CONFIRMED, SHIPPED, CANCELLED, RETURNED' },
  { name: 'totalPrice', type: 'number', required: false, description: 'Montant total commande (format historique)' },
  { name: 'currency', type: 'string', required: false, description: 'Devise (défaut TND)' },
  { name: 'customerEmail', type: 'string', required: false, description: 'E-mail client' },
  { name: 'utmSource / utmMedium / utmCampaign', type: 'string', required: false, description: 'Attribution marketing' },
]

const ORDER_PARAMETERS_EN: SchemaField[] = [
  { name: 'external_order_id', type: 'string', required: true, description: 'Your system order reference (alias: id)' },
  { name: 'address', type: 'object', required: true, description: 'Recipient address (alias: shippingAddress) — fields below' },
  { name: 'address.name', type: 'string', required: true, description: 'Recipient full name' },
  { name: 'address.phone1', type: 'string', required: true, description: 'Primary phone (CRM / COD / delivery)' },
  { name: 'address.phone2', type: 'string', required: false, description: 'Secondary phone' },
  { name: 'address.address1', type: 'string', required: true, description: 'Street address line 1' },
  { name: 'address.address2', type: 'string', required: false, description: 'Street address line 2' },
  { name: 'address.division_1', type: 'string', required: false, description: 'State / governorate' },
  { name: 'address.division_2', type: 'string', required: false, description: 'City / delegation (stored as city internally)' },
  { name: 'address.country', type: 'string', required: true, description: 'ISO-2 country code (e.g. TN, DZ, MA)' },
  { name: 'items', type: 'array', required: true, description: 'Order lines (alias: lineItems) — at least one item' },
  { name: 'items[].id', type: 'string', required: true, description: 'Shop variant id (from POST /connect/v1/products → sourceVariantId)' },
  { name: 'items[].quantity', type: 'integer', required: false, description: 'Quantity (default: 1)' },
  { name: 'items[].total_price', type: 'number', required: false, description: 'Line total; otherwise catalog price × quantity' },
  { name: 'items[].name', type: 'string', required: false, description: 'Line title when no catalog mapping (default: Article)' },
  { name: 'items[].sku', type: 'string', required: false, description: 'SKU (inventory mapping)' },
  { name: 'shipping_total', type: 'number', required: false, description: 'Shipping charged to customer (default: 0)' },
  { name: 'is_cod', type: 'boolean', required: false, description: 'Cash on delivery (alias: isCod)' },
  { name: 'auto_fulfill', type: 'boolean', required: false, description: 'Skip draft, ship directly (default: false) — stored on order' },
  { name: 'with_confirmation', type: 'boolean', required: false, description: 'Phone confirmation before shipping (default: false)' },
  { name: 'store_name', type: 'string', required: false, description: 'Source store label for internal tracking' },
  { name: 'external_order_url', type: 'string', required: false, description: 'Link to the order in your admin' },
  { name: 'status', type: 'string', required: false, description: 'OPEN, PENDING, CONFIRMED, SHIPPED, CANCELLED, RETURNED' },
  { name: 'totalPrice', type: 'number', required: false, description: 'Order total (legacy field)' },
  { name: 'currency', type: 'string', required: false, description: 'Currency code (default TND)' },
  { name: 'customerEmail', type: 'string', required: false, description: 'Customer email' },
  { name: 'utmSource / utmMedium / utmCampaign', type: 'string', required: false, description: 'Marketing attribution' },
]

const CONNECT_ERRORS_FR: ApiErrorDoc[] = [
  { http: 403, code: 'CONNECT_HTTPS_REQUIRED', message: 'HTTPS obligatoire pour l’API Connect en production.' },
  {
    http: 401,
    code: 'CONNECT_AUTH_HEADERS_MISSING',
    message:
      'En-têtes manquants : x-afterlead-api-key, x-afterlead-timestamp et x-afterlead-api-signature sont requis.',
  },
  {
    http: 401,
    code: 'CONNECT_AUTH_TIMESTAMP_INVALID',
    message: 'Horodatage invalide — Unix en secondes ou millisecondes.',
  },
  {
    http: 401,
    code: 'CONNECT_AUTH_TIMESTAMP_EXPIRED',
    message: 'Horodatage hors fenêtre autorisée (±5 minutes).',
  },
  { http: 401, code: 'CONNECT_AUTH_KEY_INVALID', message: 'Clé API invalide ou révoquée.' },
  {
    http: 401,
    code: 'CONNECT_AUTH_SIGNATURE_INVALID',
    message:
      'Signature HMAC incorrecte — utilisez le corps UTF-8 brut pour le hash SHA-256.',
  },
  {
    http: 400,
    code: 'CONNECT_ORDER_BODY_INVALID',
    message: 'JSON commande invalide — détails dans message (champs requis, types, etc.).',
  },
  {
    http: 400,
    code: 'CONNECT_PRODUCTS_BODY_INVALID',
    message: 'JSON produits invalide — détails dans message.',
  },
  {
    http: 400,
    code: 'CONNECT_ORDER_REJECTED',
    message: 'Commande refusée (ex. id manquant, ligne invalide).',
  },
  {
    http: 429,
    code: 'CONNECT_RATE_LIMITED',
    message: 'Limite dépassée : 30 requêtes / minute par clé (retryAfter en secondes).',
  },
  {
    http: 500,
    code: 'CONNECT_INTERNAL_ERROR',
    message: 'Erreur serveur inattendue — réessayez plus tard.',
  },
]

const CONNECT_ERRORS_EN: ApiErrorDoc[] = [
  { http: 403, code: 'CONNECT_HTTPS_REQUIRED', message: 'HTTPS is required for Connect API in production.' },
  {
    http: 401,
    code: 'CONNECT_AUTH_HEADERS_MISSING',
    message:
      'Missing headers: x-afterlead-api-key, x-afterlead-timestamp, and x-afterlead-api-signature are required.',
  },
  {
    http: 401,
    code: 'CONNECT_AUTH_TIMESTAMP_INVALID',
    message: 'Invalid timestamp — use Unix time in seconds or milliseconds.',
  },
  {
    http: 401,
    code: 'CONNECT_AUTH_TIMESTAMP_EXPIRED',
    message: 'Timestamp outside the allowed window (±5 minutes).',
  },
  { http: 401, code: 'CONNECT_AUTH_KEY_INVALID', message: 'Invalid or revoked API key.' },
  {
    http: 401,
    code: 'CONNECT_AUTH_SIGNATURE_INVALID',
    message: 'Invalid HMAC signature — hash the raw UTF-8 request body.',
  },
  {
    http: 400,
    code: 'CONNECT_ORDER_BODY_INVALID',
    message: 'Order JSON validation failed — see message for field details.',
  },
  {
    http: 400,
    code: 'CONNECT_PRODUCTS_BODY_INVALID',
    message: 'Products JSON validation failed — see message for field details.',
  },
  {
    http: 400,
    code: 'CONNECT_ORDER_REJECTED',
    message: 'Order rejected (e.g. missing id or invalid line item).',
  },
  {
    http: 429,
    code: 'CONNECT_RATE_LIMITED',
    message: 'Rate limit exceeded: 30 requests per minute per key (see retryAfter).',
  },
  {
    http: 500,
    code: 'CONNECT_INTERNAL_ERROR',
    message: 'Unexpected server error — retry later.',
  },
]

const PRODUCT_FIELDS_FR: SchemaField[] = [
  { name: 'sourceVariantId', type: 'string', required: true, description: 'ID variante unique côté boutique' },
  { name: 'name', type: 'string', required: true, description: 'Nom affiché dans l’ERP' },
  { name: 'sourceProductId', type: 'string', required: false, description: 'ID produit parent' },
  { name: 'sku', type: 'string', required: false, description: 'Référence SKU' },
  { name: 'price', type: 'number', required: false, description: 'Prix catalogue' },
  { name: 'inventoryQuantity', type: 'number', required: false, description: 'Stock signalé (informatif)' },
]

const fr: ApiDocsDictionary = {
  metaTitle: 'Documentation API',
  metaDescription:
    'Connectez votre boutique custom à AfterLead — formats JSON, commandes, catalogue, authentification HMAC multi-langages.',
  badge: 'Connect API · v1',
  title: 'Documentation API',
  subtitle:
    'Envoyez commandes et produits en JSON depuis votre stack. Générez vos clés dans l’ERP — Paramètres → Développeurs.',
  baseUrlLabel: 'Base URL',
  keysCta: 'Gérer les clés API',
  nav: {
    label: 'Sur cette page',
    overview: 'Vue d’ensemble',
    formats: 'Format JSON',
    auth: 'Authentification',
    orders: 'Commandes',
    products: 'Produits',
    errors: 'Codes d’erreur',
    limits: 'Limites',
  },
  overview: {
    title: 'Vue d’ensemble',
    body: 'L’API Connect s’adresse aux marchands sans Shopify, WooCommerce ou PrestaShop. Toutes les requêtes sont en POST, corps JSON, et signées HMAC.',
    bullets: [
      'Deux endpoints : /connect/v1/orders et /connect/v1/products',
      'Même clé API pour les deux — accès complet à votre organisation',
      'Ré-envoyer le même id met à jour l’enregistrement (idempotent)',
    ],
  },
  formats: {
    title: 'Format JSON accepté',
    body: 'Le corps de chaque requête doit être un objet JSON valide. Les champs non reconnus sont ignorés ; les champs invalides renvoient une erreur 400.',
    contentType: 'Content-Type: application/json — obligatoire',
    encoding: 'UTF-8. Envoyez le même octet-string pour le corps et pour le calcul de signature HMAC.',
    dates: 'Dates en ISO 8601 (ex. 2026-06-02T14:30:00Z) pour createdAt / updatedAt si besoin.',
    errors: 'Erreurs : { "statusCode", "code", "message" } — voir section Codes d’erreur.',
  },
  auth: {
    title: 'Authentification HMAC',
    body: 'Ne mettez jamais le secret dans les en-têtes. Signez chaque requête avec le Secret Key (affiché une seule fois à la création).',
    headers: [
      { name: 'x-afterlead-api-key', desc: 'Clé publique (erp_…)' },
      { name: 'x-afterlead-timestamp', desc: 'Unix en secondes ou millisecondes — fenêtre ±5 min' },
      { name: 'x-afterlead-api-signature', desc: 'HMAC-SHA256 hex du payload ci-dessous' },
    ],
    payloadTitle: 'Chaîne à signer (séparateur \\n)',
    payloadFormula: '{timestamp}\\n{METHOD}\\n{path}\\n{sha256_hex(corps_brut_UTF8)}',
    examplesTitle: 'Exemples de signature',
    langLabels: {
      node: 'Node.js',
      python: 'Python',
      php: 'PHP',
      curl: 'cURL',
      go: 'Go',
      ruby: 'Ruby',
    },
    steps: [
      'Sérialisez le body JSON (même chaîne que pour HTTP)',
      'Calculez SHA-256 hex du corps',
      'Construisez la chaîne timestamp + méthode + path + hash',
      'HMAC-SHA256 avec votre secret → en-tête x-afterlead-api-signature',
    ],
  },
  orders: {
    title: 'POST /connect/v1/orders',
    body: 'Crée ou met à jour une commande (idempotent sur external_order_id / id). Le schéma suit le modèle Shipper : address, items, is_cod — avec alias AfterLead toujours acceptés.',
    parametersTitle: 'Paramètres du corps (JSON)',
    aliasesNote:
      'Alias acceptés : id ↔ external_order_id, lineItems ↔ items, shippingAddress ↔ address, isCod ↔ is_cod. Importez d’abord le catalogue via POST /connect/v1/products pour que items[].id corresponde à sourceVariantId.',
    parameters: ORDER_PARAMETERS_FR,
    minimalTitle: 'Exemple minimal (recommandé)',
    fullTitle: 'Exemple complet',
    legacyTitle: 'Format historique AfterLead',
    statusTitle: 'Valeurs status',
    statuses: ['OPEN', 'PENDING', 'CONFIRMED', 'SHIPPED', 'CANCELLED', 'RETURNED'],
    responseTitle: 'Réponse 200',
  },
  products: {
    title: 'POST /connect/v1/products',
    body: 'Importe ou met à jour des variantes catalogue. Tableau products avec au moins un élément.',
    fieldsTitle: 'Champs products[]',
    responseTitle: 'Réponse 200',
    fields: PRODUCT_FIELDS_FR,
  },
  errors: {
    title: 'Codes d’erreur',
    body: 'Toutes les erreurs de l’API Connect renvoient un JSON structuré avec un code machine (CONNECT_*) et un message lisible. Utilisez code pour la logique de retry côté client.',
    shapeTitle: 'Format de réponse d’erreur',
    shapeNote:
      'Le champ message peut inclure des détails de validation (400). Pour CONNECT_RATE_LIMITED, retryAfter indique le délai conseillé en secondes.',
    tableLabels: { http: 'HTTP', code: 'Code', message: 'Message' },
    codes: CONNECT_ERRORS_FR,
  },
  limits: {
    title: 'Limites & bonnes pratiques',
    items: [
      '30 requêtes / minute par clé API',
      'HTTPS obligatoire en production',
      'Révoquez une clé compromise immédiatement',
      'Ne commitez jamais le secret — variables d’environnement uniquement',
    ],
  },
  schemaTable: {
    field: 'Champ',
    type: 'Type',
    required: 'Requis',
    requiredYes: 'Oui',
    requiredNo: 'Non',
    description: 'Description',
  },
  methodPost: 'POST',
  copy: 'Copier',
  copied: 'Copié',
}

// Simpler: duplicate EN properly
const en: ApiDocsDictionary = {
  ...fr,
  metaTitle: 'API Documentation',
  metaDescription:
    'Connect your custom store to AfterLead — JSON formats, orders, catalog, HMAC auth with multi-language examples.',
  title: 'API Documentation',
  subtitle:
    'Send orders and products as JSON from your stack. Create keys in the ERP under Settings → Developers.',
  keysCta: 'Manage API keys',
  nav: {
    label: 'On this page',
    overview: 'Overview',
    formats: 'JSON format',
    auth: 'Authentication',
    orders: 'Orders',
    products: 'Products',
    errors: 'Error codes',
    limits: 'Limits',
  },
  overview: {
    title: 'Overview',
    body: 'Connect API is for merchants not on Shopify, WooCommerce, or PrestaShop. All requests are POST with a JSON body and HMAC signature.',
    bullets: [
      'Two endpoints: /connect/v1/orders and /connect/v1/products',
      'One API key grants access to both for your organization',
      'Re-sending the same id updates the record (idempotent)',
    ],
  },
  formats: {
    title: 'Accepted JSON format',
    body: 'Each request body must be a valid JSON object. Unknown fields are stripped; invalid fields return HTTP 400.',
    contentType: 'Content-Type: application/json — required',
    encoding: 'UTF-8. Use the exact same byte string for HTTP body and HMAC body hash.',
    dates: 'Dates as ISO 8601 (e.g. 2026-06-02T14:30:00Z) for createdAt / updatedAt when needed.',
    errors: 'Errors: { "statusCode", "code", "message" } — see Error codes section.',
  },
  auth: {
    ...fr.auth,
    title: 'HMAC authentication',
    body: 'Never put the secret in headers. Sign every request with the Secret Key (shown only once at creation).',
    payloadTitle: 'String to sign (\\n separated)',
    payloadFormula: '{timestamp}\\n{METHOD}\\n{path}\\n{sha256_hex(raw_UTF8_body)}',
    examplesTitle: 'Signing examples',
    steps: [
      'Serialize the JSON body (same string as sent over HTTP)',
      'Compute SHA-256 hex of the body',
      'Build timestamp + method + path + hash string',
      'HMAC-SHA256 with your secret → x-afterlead-api-signature header',
    ],
  },
  orders: {
    title: 'POST /connect/v1/orders',
    body: 'Creates or updates an order (idempotent on external_order_id / id). Schema mirrors Shipper-style payloads: address, items, is_cod — legacy AfterLead field names still work.',
    parametersTitle: 'Request body parameters',
    aliasesNote:
      'Accepted aliases: id ↔ external_order_id, lineItems ↔ items, shippingAddress ↔ address, isCod ↔ is_cod. Sync catalog first via POST /connect/v1/products so items[].id matches sourceVariantId.',
    parameters: ORDER_PARAMETERS_EN,
    minimalTitle: 'Minimal example (recommended)',
    fullTitle: 'Full example',
    legacyTitle: 'Legacy AfterLead format',
    statusTitle: 'status values',
    statuses: ['OPEN', 'PENDING', 'CONFIRMED', 'SHIPPED', 'CANCELLED', 'RETURNED'],
    responseTitle: '200 response',
  },
  products: {
    title: 'POST /connect/v1/products',
    body: 'Imports or updates catalog variants. products array with at least one item.',
    fieldsTitle: 'products[] fields',
    responseTitle: '200 response',
    fields: [
      { name: 'sourceVariantId', type: 'string', required: true, description: 'Unique shop variant id' },
      { name: 'name', type: 'string', required: true, description: 'Display name in ERP' },
      { name: 'sourceProductId', type: 'string', required: false, description: 'Parent product id' },
      { name: 'sku', type: 'string', required: false, description: 'SKU reference' },
      { name: 'price', type: 'number', required: false, description: 'Catalog price' },
      { name: 'inventoryQuantity', type: 'number', required: false, description: 'Reported stock (informational)' },
    ],
  },
  errors: {
    title: 'Error codes',
    body: 'Every Connect API error returns structured JSON with a machine-readable code (CONNECT_*) and a human message. Branch on code for retries in your integration.',
    shapeTitle: 'Error response shape',
    shapeNote:
      'The message field may include validation details (400). For CONNECT_RATE_LIMITED, retryAfter is the suggested wait in seconds.',
    tableLabels: { http: 'HTTP', code: 'Code', message: 'Message' },
    codes: CONNECT_ERRORS_EN,
  },
  limits: {
    title: 'Limits & best practices',
    items: [
      '30 requests / minute per API key',
      'HTTPS required in production',
      'Revoke compromised keys immediately',
      'Never commit the secret — use environment variables only',
    ],
  },
  schemaTable: {
    field: 'Field',
    type: 'Type',
    required: 'Required',
    requiredYes: 'Yes',
    requiredNo: 'No',
    description: 'Description',
  },
  copy: 'Copy',
  copied: 'Copied',
}

export function getApiDocsDictionary(locale: Locale): ApiDocsDictionary {
  if (locale === 'en') return en
  if (locale === 'ar') return en
  return fr
}

export { SIGN_SNIPPET_LANGS, API_DOCS_ORDER_MINIMAL, API_DOCS_ORDER_FULL, API_DOCS_PRODUCTS_RESPONSE }

export const API_DOCS_ERROR_EXAMPLE = `{
  "statusCode": 401,
  "code": "CONNECT_AUTH_SIGNATURE_INVALID",
  "message": "HMAC signature does not match the request. Use the raw UTF-8 body for the SHA-256 hash."
}`

export const API_DOCS_ORDER_RESPONSE = `{
  "ok": true,
  "order": {
    "id": "clx…",
    "sourceOrderId": "order-1001",
    "sourceOrderNumber": "1001",
    "status": "CONFIRMED"
  }
}`

export const API_DOCS_PRODUCTS_EXAMPLE = `{
  "products": [
    {
      "sourceVariantId": "var-42",
      "sourceProductId": "prod-7",
      "sku": "SKU-A",
      "name": "Produit A",
      "price": 60.25
    }
  ]
}`
