/** File d’attente scan WMS tolérante hors ligne (localStorage). */

export type WmsOfflineScan = {
  id: string
  path: string
  body: unknown
  createdAt: number
}

const KEY = 'erp.wms.offlineScanQueue'

export function loadWmsOfflineQueue(): WmsOfflineScan[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as WmsOfflineScan[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function save(queue: WmsOfflineScan[]) {
  localStorage.setItem(KEY, JSON.stringify(queue.slice(-200)))
}

export function enqueueWmsOfflineScan(path: string, body: unknown) {
  const queue = loadWmsOfflineQueue()
  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    path,
    body,
    createdAt: Date.now(),
  })
  save(queue)
  return queue.length
}

export function clearWmsOfflineQueue() {
  save([])
}

export async function flushWmsOfflineQueue(
  token: string,
  post: (path: string, body: unknown) => Promise<unknown>,
) {
  const queue = loadWmsOfflineQueue()
  if (!queue.length) return { flushed: 0, remaining: 0 }
  const remaining: WmsOfflineScan[] = []
  let flushed = 0
  for (const item of queue) {
    try {
      await post(item.path, item.body)
      flushed++
    } catch {
      remaining.push(item)
    }
  }
  save(remaining)
  void token
  return { flushed, remaining: remaining.length }
}
