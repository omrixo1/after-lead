// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createMemoryErpCacheBackend,
  resetErpCacheDbForTests,
  setErpCacheBackendForTests,
} from '@/lib/erp-cache-db'
import {
  CONFIRMATION_QUEUE_TTL_MS,
  enqueueWmsOfflineScan,
  flushWmsOfflineQueueScoped,
  listConfirmationQueueItems,
  listWmsOfflineScans,
  resetOfflineQueuesMigrationForTests,
  setOfflineQueueScope,
  withOfflineFlushLock,
  writeConfirmationQueueForScope,
  type ConfirmationQueueItem,
  type OfflineQueueScope,
} from '@/lib/offline-queues'

const scopeA: OfflineQueueScope = { tenantId: 't1', userId: 'uA' }
const scopeB: OfflineQueueScope = { tenantId: 't1', userId: 'uB' }

function outcomeItem(scope: OfflineQueueScope, orderId: string): ConfirmationQueueItem {
  const id = `${orderId}-mut1`
  return {
    id,
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: Date.now(),
    clientMutationId: 'mut1',
    sessionId: 'sess1',
    orderId,
    body: {
      outcome: 'no_answer',
      skipNext: true,
      clientMutationId: 'mut1',
    },
  }
}

describe('offline-queues', () => {
  beforeEach(() => {
    setErpCacheBackendForTests(createMemoryErpCacheBackend())
    resetOfflineQueuesMigrationForTests()
    setOfflineQueueScope(scopeA)
  })

  afterEach(() => {
    setErpCacheBackendForTests(null)
    resetErpCacheDbForTests()
    resetOfflineQueuesMigrationForTests()
    setOfflineQueueScope(null)
  })

  it('does not send user A items when flushing as user B', async () => {
    await writeConfirmationQueueForScope(scopeA, [outcomeItem(scopeA, 'oA')])
    await writeConfirmationQueueForScope(scopeB, [outcomeItem(scopeB, 'oB')])

    const sent: string[] = []
    const { flushConfirmationQueue } = await import('@/lib/offline-queues')
    const res = await flushConfirmationQueue(scopeB, async (item) => {
      sent.push(item.orderId)
    })
    expect(res.flushed).toBe(1)
    expect(sent).toEqual(['oB'])
    expect(await listConfirmationQueueItems(scopeA)).toHaveLength(1)
    expect((await listConfirmationQueueItems(scopeB))).toHaveLength(0)
  })

  it('keeps wrong-workspace items during scoped flush', async () => {
    await enqueueWmsOfflineScan(scopeA, '/wms/a', { x: 1 })
    await enqueueWmsOfflineScan(scopeB, '/wms/b', { x: 2 })

    const paths: string[] = []
    await flushWmsOfflineQueueScoped(scopeA, async (item) => {
      paths.push(item.path)
    })

    expect(paths).toEqual(['/wms/a'])
    expect((await listWmsOfflineScans(scopeB)).map((i) => i.path)).toEqual(['/wms/b'])
  })

  it('does not send expired confirmation or WMS items', async () => {
    const old = Date.now() - CONFIRMATION_QUEUE_TTL_MS - 1_000
    const expiredConf: ConfirmationQueueItem = {
      ...outcomeItem(scopeA, 'old'),
      savedAt: old,
    }
    await writeConfirmationQueueForScope(scopeA, [expiredConf])

    const { flushConfirmationQueue } = await import('@/lib/offline-queues')
    let sent = 0
    const res = await flushConfirmationQueue(scopeA, async () => {
      sent++
    })
    expect(sent).toBe(0)
    expect(res.flushed).toBe(0)
    const items = await listConfirmationQueueItems(scopeA)
    expect(items[0]?.status).toBe('expired')

    await enqueueWmsOfflineScan(scopeA, '/wms/old', {})
    const allWms = await listWmsOfflineScans(scopeA)
    allWms[0]!.savedAt = Date.now() - 25 * 60 * 60_000
    const { erpCachePutMany, ERP_CACHE_STORE } = await import('@/lib/erp-cache-db')
    await erpCachePutMany(ERP_CACHE_STORE.wmsOfflineScans, allWms)

    let wmsSent = 0
    const wmsRes = await flushWmsOfflineQueueScoped(scopeA, async () => {
      wmsSent++
    })
    expect(wmsSent).toBe(0)
    expect(wmsRes.flushed).toBe(0)
  })

  it('serializes flush with navigator.locks', async () => {
    const order: string[] = []
    const request = vi.fn(async (_name: string, fn: () => Promise<void>) => {
      order.push('lock-start')
      await fn()
      order.push('lock-end')
    })
    vi.stubGlobal('navigator', { ...navigator, locks: { request } })

    await withOfflineFlushLock(async () => {
      order.push('work')
    })

    expect(request).toHaveBeenCalledWith('erp-offline-flush', expect.any(Function))
    expect(order).toEqual(['lock-start', 'work', 'lock-end'])

    vi.unstubAllGlobals()
  })
})