/**
 * Test contrôlé UNE commande Shipper : création → étiquette → annulation.
 *
 * ⚠️ ÉCRIT chez le transporteur réel. Garde-fou obligatoire :
 *   CONFIRM_LIVE_ORDER_TEST=1 npm run shipper:order-test
 *
 * Clé : SHIPPER_API_KEY (env) ou compte Shipper CONNECTED en base.
 * Produit : SHIPPER_TEST_VARIANT_ID (UUID variante Shipper) ou, à défaut,
 * la première variante du catalogue Shipper. Destinataire de test :
 * SHIPPER_TEST_NAME / _PHONE (défauts ci-dessous), division = première
 * gouvernorat/délégation renvoyés par l’API. La commande créée est
 * annulée en fin de script ; vérifiez quand même dans le dashboard Shipper.
 *
 * Étiquette : Shipper n’expose pas d’étiquette API dans notre intégration —
 * l’étape « étiquette » relit la commande créée (numéro de suivi) ; le
 * bordereau imprimable se génère dans After Lead (Livraison).
 */
import { config as loadDotenv } from 'dotenv'
import { writeFileSync } from 'fs'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })

import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { ShipperClient, type ShipperFetch } from '../src/fulfillment/shipper/shipper-client'
import { buildShipperOrderBody } from '../src/fulfillment/shipper/shipper-payload'

const prisma = new PrismaClient()

const writeFetch: ShipperFetch = async (input) => {
  const response = await fetch(input.url, {
    method: input.method,
    headers: input.headers,
    body: input.body,
  })
  const text = await response.text()
  let body: unknown = text
  if (text) {
    try {
      body = JSON.parse(text) as unknown
    } catch {
      body = text
    }
  }
  const headers: Record<string, string> = {}
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value
  })
  return { status: response.status, body, headers }
}

async function resolveApiKey(): Promise<string> {
  if (process.env.SHIPPER_API_KEY?.trim()) return process.env.SHIPPER_API_KEY.trim()
  const account = await prisma.fulfillmentAccount.findFirst({
    where: { provider: 'shipper', status: 'CONNECTED' },
    select: { credentialsEnc: true },
  })
  if (!account?.credentialsEnc) {
    throw new Error(
      'Aucune clé Shipper : définissez SHIPPER_API_KEY ou connectez Shipper dans Réglages → Intégrations.',
    )
  }
  const crypto = new CredentialsCryptoService({
    get: (key: string) => process.env[key],
  } as never)
  return crypto.decryptUtf8(account.credentialsEnc)
}

type Division = { id?: number; name?: string }

async function main() {
  if (process.env.CONFIRM_LIVE_ORDER_TEST !== '1') {
    console.log(
      'Refusé : ce script crée puis annule une VRAIE commande Shipper.\n' +
        'Relancez avec CONFIRM_LIVE_ORDER_TEST=1 pour confirmer.',
    )
    process.exitCode = 1
    return
  }

  const client = new ShipperClient(await resolveApiKey(), writeFetch)

  console.log('1/5 Divisions TN…')
  const top = await client.request('GET', '/countries/TN/divisions?level=1')
  if (top.status >= 400) throw new Error(`Divisions niveau 1 : HTTP ${top.status}`)
  const level1 = (top.body as { data?: Division[] }).data ?? (top.body as Division[])
  const gov = level1[0]
  if (!gov?.name) throw new Error('Aucune division niveau 1 renvoyée par Shipper.')
  const child = await client.request('GET', `/countries/TN/divisions?level=2&parent_id=${gov.id}`)
  const level2 = (child.body as { data?: Division[] }).data ?? (child.body as Division[])
  const delegation = level2[0]
  if (!delegation?.name) throw new Error('Aucune délégation renvoyée pour ce gouvernorat.')
  console.log(`   ${gov.name} → ${delegation.name}`)

  console.log('2/5 Produit de test…')
  let variantId = process.env.SHIPPER_TEST_VARIANT_ID?.trim()
  if (!variantId) {
    const res = await client.request('GET', '/products?per_page=1&page=1')
    const rows = (res.body as { data?: Array<{ uuid: string; variants?: Array<{ uuid: string }> }> }).data ??
      (res.body as Array<{ uuid: string; variants?: Array<{ uuid: string }> }>)
    const first = rows[0]
    variantId = first?.variants?.[0]?.uuid ?? first?.uuid
  }
  if (!variantId) throw new Error('Aucun produit Shipper — définissez SHIPPER_TEST_VARIANT_ID.')
  console.log(`   variante ${variantId}`)

  console.log('3/5 Création de la commande de test…')
  const body = buildShipperOrderBody({
    name: process.env.SHIPPER_TEST_NAME ?? 'Test After Lead',
    phone: process.env.SHIPPER_TEST_PHONE ?? '20000000',
    address1: process.env.SHIPPER_TEST_ADDRESS ?? 'Adresse de test',
    division1: gov.name,
    division2: delegation.name,
    items: [{ id: variantId, quantity: 1, total_price: 10 }],
    shippingTotal: 7,
    isCod: true,
    storeName: 'After Lead (test)',
    externalOrderId: `afterlead-test-${Date.now()}`,
    externalOrderUrl: 'https://app.afterlead.io',
  })
  const created = await client.request('POST', '/orders', body)
  if (created.status >= 400) {
    throw new Error(`Création refusée : HTTP ${created.status} ${JSON.stringify(created.body).slice(0, 400)}`)
  }
  const orderId = String((created.body as { id?: number | string }).id ?? '')
  if (!orderId) throw new Error(`Réponse création sans id : ${JSON.stringify(created.body).slice(0, 300)}`)
  console.log(`   commande Shipper #${orderId}`)

  console.log('4/5 Étiquette (relecture commande + suivi)…')
  const detail = await client.request('GET', `/orders/${orderId}`)
  if (detail.status >= 400) throw new Error(`Relecture : HTTP ${detail.status}`)
  const detailBody = (detail.body ?? {}) as Record<string, unknown>
  const labelUrl =
    (typeof detailBody.label_url === 'string' && detailBody.label_url) ||
    (typeof detailBody.waybill_url === 'string' && detailBody.waybill_url) ||
    null
  if (labelUrl) {
    const res = await fetch(labelUrl)
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer())
      const path = `/tmp/shipper-label-${orderId}.pdf`
      writeFileSync(path, buf)
      console.log(`   étiquette téléchargée : ${path}`)
    }
  } else {
    console.log(
      `   pas d’URL d’étiquette dans la réponse (suivi : ${String(detailBody.tracking_number ?? detailBody.tracking ?? '—')}). ` +
        'Le bordereau s’imprime depuis After Lead.',
    )
  }

  console.log('5/5 Annulation de la commande de test…')
  const cancelled = await client.request('POST', `/orders/${orderId}/cancel`)
  if (cancelled.status >= 400) {
    throw new Error(
      `ANNULATION REFUSÉE : HTTP ${cancelled.status} — annulez la commande #${orderId} manuellement dans Shipper !`,
    )
  }
  console.log('   annulée.')
  console.log('TEST SHIPPER TERMINÉ (création → étiquette → annulation).')
}

main()
  .catch((err) => {
    console.error(`ÉCHEC : ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
