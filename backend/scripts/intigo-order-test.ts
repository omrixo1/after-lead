/**
 * Test contrôlé UNE commande Intigo : création → bordereau → annulation.
 *
 * ⚠️ ÉCRIT chez le transporteur réel. Garde-fou obligatoire :
 *   CONFIRM_LIVE_ORDER_TEST=1 npm run intigo:order-test
 *
 * Clé : INTIGO_API_KEY (env) ou compte Intigo connecté en base.
 * Destinataire de test : INTIGO_TEST_NAME / _PHONE / _CITY (défauts Tunis),
 * montant COD faible (INTIGO_TEST_PRICE, défaut 10 DT). Le colis créé est
 * annulé en fin de script ; vérifiez quand même dans le dashboard Intigo.
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })

import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { IntigoClient } from '../src/shipping/intigo/intigo-client'

const prisma = new PrismaClient()

async function resolveApiKey(): Promise<string> {
  if (process.env.INTIGO_API_KEY?.trim()) return process.env.INTIGO_API_KEY.trim()
  const account = await prisma.carrierAccount.findFirst({
    where: { carrierKey: 'intigo', active: true },
    select: { credentialsEnc: true },
  })
  if (!account?.credentialsEnc) {
    throw new Error(
      'Aucune clé Intigo : définissez INTIGO_API_KEY ou connectez Intigo dans Réglages → Intégrations.',
    )
  }
  const crypto = new CredentialsCryptoService({
    get: (key: string) => process.env[key],
  } as never)
  const creds = crypto.decryptJson<{ apiKey?: string }>(account.credentialsEnc)
  if (!creds.apiKey) throw new Error('Compte Intigo connecté sans clé API lisible.')
  return creds.apiKey
}

async function main() {
  if (process.env.CONFIRM_LIVE_ORDER_TEST !== '1') {
    console.log(
      'Refusé : ce script crée puis annule un VRAI colis Intigo.\n' +
        'Relancez avec CONFIRM_LIVE_ORDER_TEST=1 pour confirmer.',
    )
    process.exitCode = 1
    return
  }

  const client = new IntigoClient(await resolveApiKey())
  const cid = `afterlead-test-${Date.now()}`

  console.log('1/4 Adresses de ramassage…')
  const pickups = await client.listPickupAddresses()
  if (!pickups.length) throw new Error('Aucune adresse de ramassage Intigo — créez-en une d’abord.')
  const pickup = pickups[0]!
  console.log(`   pickup #${pickup.index ?? pickup.id} (${pickup.city_name ?? '?'})`)

  console.log('2/4 Création du colis de test…')
  const batch = await client.createBatchByName(
    [
      {
        recipient_name: process.env.INTIGO_TEST_NAME ?? 'Test After Lead',
        phone1: process.env.INTIGO_TEST_PHONE ?? '20000000',
        destination_address: process.env.INTIGO_TEST_ADDRESS ?? 'Adresse de test, Tunis',
        city_name: process.env.INTIGO_TEST_CITY ?? pickup.city_name ?? 'Tunis',
        price: Number(process.env.INTIGO_TEST_PRICE ?? 10),
        description: 'Colis de test After Lead (annulé automatiquement)',
        additional_info: 'TEST — ne pas livrer',
        can_open: false,
        pickup_index: pickup.index ?? undefined,
        cid,
      },
    ],
    { platform: 'afterlead', version: 'order-test', shop_url: process.env.INTIGO_TEST_SHOP_URL ?? '' },
  )
  const created = batch.results.find((r) => r.success && r.nid)
  if (!created?.nid) {
    throw new Error(`Création refusée : ${JSON.stringify(batch.results).slice(0, 400)}`)
  }
  console.log(`   colis créé : NID ${created.nid} (cid ${cid})`)

  console.log('3/4 Bordereau…')
  const html = await client.fetchBordereauHtml([created.nid])
  console.log(`   bordereau reçu (${html.length} caractères HTML) — étiquette OK`)

  console.log('4/4 Annulation du colis de test…')
  const cancelled = await client.cancel(created.nid)
  console.log(`   annulé : ${cancelled.message ?? 'OK'}`)

  const detail = await client.getParcel(created.nid)
  console.log(`Vérification finale : statut brut = ${detail.status} (${detail.status_label})`)
  console.log('TEST INTIGO TERMINÉ (création → bordereau → annulation).')
}

main()
  .catch((err) => {
    console.error(`ÉCHEC : ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
