import { PROD_PUBLIC_API_URL } from '../../common/external-webhook-guard'
import {
  demandPublicApiBase,
  isProdSupabaseDatabase,
  rewriteInstallUrlHost,
  shouldBlockMarkReadyOnNonProdApi,
} from './connection-request-public-api'

const PROD_POOLER =
  'postgresql://postgres.sogddoqrarcddzvrmtav:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres'
const LOCAL_TEST = 'postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'

describe('connection-request public API base', () => {
  const prev = {
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    PRISMA_USE_DIRECT_URL: process.env.PRISMA_USE_DIRECT_URL,
    JEST_WORKER_ID: process.env.JEST_WORKER_ID,
  }

  afterEach(() => {
    process.env.DATABASE_URL = prev.DATABASE_URL
    process.env.DIRECT_URL = prev.DIRECT_URL
    if (prev.PRISMA_USE_DIRECT_URL === undefined) delete process.env.PRISMA_USE_DIRECT_URL
    else process.env.PRISMA_USE_DIRECT_URL = prev.PRISMA_USE_DIRECT_URL
    if (prev.JEST_WORKER_ID === undefined) delete process.env.JEST_WORKER_ID
    else process.env.JEST_WORKER_ID = prev.JEST_WORKER_ID
  })

  it('détecte le projet Supabase prod via postgres.<ref>', () => {
    expect(isProdSupabaseDatabase(PROD_POOLER)).toBe(true)
    expect(isProdSupabaseDatabase(LOCAL_TEST)).toBe(false)
  })

  it('DB prod → Demandes utilisent api.afterlead.io même si PUBLIC_API_URL est api-dev', () => {
    process.env.PRISMA_USE_DIRECT_URL = '0'
    process.env.DATABASE_URL = PROD_POOLER
    process.env.DIRECT_URL = PROD_POOLER
    expect(demandPublicApiBase('https://api-dev.afterlead.io')).toBe(PROD_PUBLIC_API_URL)
  })

  it('DB locale → conserve PUBLIC_API_URL configuré', () => {
    process.env.PRISMA_USE_DIRECT_URL = '0'
    process.env.DATABASE_URL = LOCAL_TEST
    delete process.env.DIRECT_URL
    expect(demandPublicApiBase('https://api-dev.afterlead.io/')).toBe('https://api-dev.afterlead.io')
  })

  it('bloque Marquer prêt hors API prod quand la DB n’est pas prod (hors Jest runtime)', () => {
    process.env.PRISMA_USE_DIRECT_URL = '0'
    process.env.DATABASE_URL = LOCAL_TEST
    delete process.env.DIRECT_URL
    delete process.env.JEST_WORKER_ID
    expect(shouldBlockMarkReadyOnNonProdApi('https://api-dev.afterlead.io')).toBe(true)
    expect(shouldBlockMarkReadyOnNonProdApi(PROD_PUBLIC_API_URL)).toBe(false)
  })

  it('ne bloque pas Marquer prêt si la DB est prod (liens réécrits vers api.afterlead.io)', () => {
    process.env.PRISMA_USE_DIRECT_URL = '0'
    process.env.DATABASE_URL = PROD_POOLER
    delete process.env.JEST_WORKER_ID
    expect(shouldBlockMarkReadyOnNonProdApi('https://api-dev.afterlead.io')).toBe(false)
  })

  it('Jest runtime : pas de blocage (e2e *_test)', () => {
    process.env.PRISMA_USE_DIRECT_URL = '0'
    process.env.DATABASE_URL = LOCAL_TEST
    process.env.JEST_WORKER_ID = '1'
    expect(shouldBlockMarkReadyOnNonProdApi('http://127.0.0.1:5001')).toBe(false)
  })

  it('réécrit l’hôte d’un lien stable déjà stocké', () => {
    expect(
      rewriteInstallUrlHost(
        'https://api-dev.afterlead.io/apps/shopify/start/tok_abc',
        PROD_PUBLIC_API_URL,
      ),
    ).toBe('https://api.afterlead.io/apps/shopify/start/tok_abc')
  })
})
