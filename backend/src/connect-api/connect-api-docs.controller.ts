import { Controller, Get, Header } from '@nestjs/common'

import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import {
  CONNECT_API_KEY_HEADER,
  CONNECT_API_SIGNATURE_HEADER,
  CONNECT_API_TIMESTAMP_HEADER,
} from './connect-api.constants'

@Controller()
@Public()
@SkipTenantCheck()
export class ConnectApiDocsController {
  @Get('docs')
  @Header('Content-Type', 'text/html; charset=utf-8')
  docsHtml(): string {
    const keyH = CONNECT_API_KEY_HEADER
    const tsH = CONNECT_API_TIMESTAMP_HEADER
    const sigH = CONNECT_API_SIGNATURE_HEADER
    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>API Connect — Documentation</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 52rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.55; color: #1f2937; }
    h1 { font-size: 1.5rem; } h2 { font-size: 1.15rem; margin-top: 2rem; }
    code, pre { font-family: ui-monospace, monospace; font-size: 0.85rem; }
    pre { background: #f3f4f6; padding: 1rem; overflow-x: auto; border-radius: 8px; }
    table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
    th, td { border: 1px solid #e5e7eb; padding: 0.5rem 0.75rem; text-align: left; }
    th { background: #f9fafb; }
  </style>
</head>
<body>
  <h1>API Connect (boutique custom)</h1>
  <p>Envoyez commandes et produits depuis votre propre stack. Les clés se gèrent dans <strong>Paramètres → Développeurs</strong>.</p>

  <h2>Authentification (HMAC)</h2>
  <p>Chaque requête doit inclure :</p>
  <table>
    <tr><th>En-tête</th><th>Description</th></tr>
    <tr><td><code>${keyH}</code></td><td>Clé API publique (<code>erp_…</code>)</td></tr>
    <tr><td><code>${tsH}</code></td><td>Horodatage Unix (secondes ou millisecondes), ±5 minutes</td></tr>
    <tr><td><code>${sigH}</code></td><td>Signature HMAC-SHA256 hex du payload ci-dessous</td></tr>
  </table>
  <p>Payload signé (secret = Secret Key affiché une seule fois à la création) :</p>
  <pre>{timestamp}\\n{METHOD}\\n{path}\\n{sha256_hex(body)}</pre>
  <p>Exemple Node.js :</p>
  <pre>const crypto = require('crypto')
function sign({ secret, timestamp, method, path, body }) {
  const bodyRaw = typeof body === 'string' ? body : JSON.stringify(body)
  const bodyHash = crypto.createHash('sha256').update(bodyRaw).digest('hex')
  const payload = \`\${timestamp}\\n\${method.toUpperCase()}\\n\${path}\\n\${bodyHash}\`
  return crypto.createHmac('sha256', secret).update(payload).digest('hex')
}</pre>

  <h2>POST /connect/v1/orders</h2>
  <p>Crée ou met à jour une commande (id = identifiant unique côté boutique).</p>
  <pre>{
  "id": "order-1001",
  "orderNumber": "1001",
  "status": "CONFIRMED",
  "customerName": "Client",
  "customerPhone": "+21612345678",
  "totalPrice": 120.5,
  "currency": "TND",
  "lineItems": [
    { "name": "Produit A", "quantity": 2, "sourceVariantId": "var-42", "sku": "SKU-A", "price": 60.25 }
  ]
}</pre>
  <p>Réponse : <code>{ "ok": true, "order": { "id", "sourceOrderId", "sourceOrderNumber", "status" } }</code></p>

  <h2>POST /connect/v1/products</h2>
  <p>Importe ou met à jour des variantes catalogue.</p>
  <pre>{
  "products": [
    {
      "sourceVariantId": "var-42",
      "sourceProductId": "prod-7",
      "sku": "SKU-A",
      "name": "Produit A",
      "price": 60.25
    }
  ]
}</pre>
  <p>Réponse : <code>{ "ok": true, "synced", "created", "updated" }</code></p>

  <h2>Codes d’erreur</h2>
  <p>Format : <code>{ "statusCode", "code", "message" }</code> — ex. <code>CONNECT_AUTH_SIGNATURE_INVALID</code>, <code>CONNECT_RATE_LIMITED</code> (429 + <code>retryAfter</code>).</p>

  <h2>Production</h2>
  <ul>
    <li>HTTPS obligatoire</li>
    <li>Variable serveur <code>DEVELOPER_API_ENCRYPTION_KEY</code> (32 octets, <code>openssl rand -hex 32</code>)</li>
  </ul>
</body>
</html>`
  }
}
