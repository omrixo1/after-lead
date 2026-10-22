/**
 * Diagnostic Intigo en lecture seule. Aucune création / modification.
 * Usage : npm run intigo:smoke
 *
 * Lit la clé depuis INTIGO_API_KEY, sinon depuis le compte Intigo connecté
 * (base locale). Vérifie : clé (adresses d’enlèvement), régions (villes +
 * délégations de la première ville), et un lookup de statut si un colis
 * Intigo existe déjà en base.
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env'), override: true })

import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { IntigoClient, type IntigoFetch } from '../src/shipping/intigo/intigo-client'

const READ_ONLY_POST = /\/api\/v3\/parcels\/status$/

const readOnlyFetch: IntigoFetch = async (input) => {
  const isRead = input.method === 'GET' || (input.method === 'POST' && READ_ONLY_POST.test(input.url))
  if (!isRead) {
    throw new Error(`Smoke test en lecture seule : ${input.method} ${input.url} refusé`)
  }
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
  return { status: response.status, body, text, headers }
}

async function resolveApiKey(prisma: PrismaClient): Promise<string> {
  const fromEnv = process.env.INTIGO_API_KEY?.trim()
  if (fromEnv) return fromEnv
  const account = await prisma.carrierAccount.findFirst({
    where: { carrierKey: 'intigo', active: true },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  })
  if (!account?.credentialsEnc) return ''
  const crypto = new CredentialsCryptoService({
    get: (key: string) => process.env[key],
  } as never)
  try {
    const creds = crypto.decryptJson(account.credentialsEnc) as { apiKey?: unknown }
    return typeof creds.apiKey === 'string' ? creds.apiKey : ''
  } catch {
    return crypto.decryptUtf8(account.credentialsEnc)
  }
}

async function main() {
  const prisma = new PrismaClient()
  try {
    const apiKey = await resolveApiKey(prisma)
    if (!apiKey) {
      console.error('✗ Aucune clé Intigo : définissez INTIGO_API_KEY ou connectez Intigo dans l’application.')
      process.exitCode = 1
      return
    }
    const client = new IntigoClient(apiKey, readOnlyFetch)

    console.log('— Intigo smoke (lecture seule) —')

    const pickups = await client.listPickupAddresses()
    console.log(`✓ Clé acceptée — ${pickups.length} adresse(s) d’enlèvement`)
    for (const p of pickups.slice(0, 5)) {
      console.log(`  · pickup_index=${p.index ?? '—'} ${p.city_name ?? ''} ${p.district_name ?? ''} — ${p.street_address ?? ''}`)
    }

    const cities = await client.listCities()
    console.log(`✓ Régions : ${cities.length} ville(s) / gouvernorat(s)`)
    if (cities[0]) {
      const districts = await client.listDistricts(cities[0].id)
      console.log(`  · ${cities[0].name} : ${districts.length} délégation(s)`)
    }

    const last = await prisma.order.findFirst({
      where: { carrier: 'intigo', trackingNumber: { not: null } },
      orderBy: { carrierUpdatedAt: 'desc' },
      select: { trackingNumber: true, externalNumber: true },
    })
    if (last?.trackingNumber) {
      const [item] = await client.bulkStatus([last.trackingNumber])
      console.log(
        `✓ Lookup statut ${last.externalNumber ?? ''} (${last.trackingNumber}) : ` +
          (item?.found ? `${item.status} — ${item.status_label ?? ''}` : 'introuvable côté Intigo'),
      )
    } else {
      console.log('· Lookup statut : aucun colis Intigo en base — étape sautée')
    }

    console.log('✓ Diagnostic terminé, aucune écriture effectuée')
  } catch (err) {
    console.error(`✗ ${err instanceof Error ? err.message : err}`)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

void main()
