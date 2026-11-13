import { readScan, type ClassifiedScan, type ScanSource } from '@afterlead/shared'

export type ScanInput = {
  data: string
  source: ScanSource
  labelType?: string | null
  /** Honeywell sends the AIM id separately from the data. */
  aimId?: string | null
}

export type ScanEvent = ClassifiedScan & { source: ScanSource; at: number; seq: number }

export type ScanPipeline = {
  push(input: ScanInput): ScanEvent | null
  readonly duplicates: number
  reset(): void
}

/**
 * Normalise → classify → dedupe. A re-read of the same key within `dedupeMs`
 * (trigger held, camera seeing the same label each frame) is dropped.
 */
export function createScanPipeline(opts: { dedupeMs?: number; now?: () => number } = {}): ScanPipeline {
  const dedupeMs = opts.dedupeMs ?? 1500
  const now = opts.now ?? Date.now
  let last: { id: string; at: number } | null = null
  let duplicates = 0
  let seq = 0

  return {
    push(input) {
      const data = input.aimId && !input.data.startsWith(']') ? `${input.aimId}${input.data}` : input.data
      const scan = readScan(data, { labelType: input.labelType })
      if (scan.kind === 'empty') return null
      const at = now()
      const id = `${scan.kind}:${scan.key ?? scan.value}`
      if (last && last.id === id && at - last.at < dedupeMs) {
        last = { id, at }
        duplicates++
        return null
      }
      last = { id, at }
      seq++
      return { ...scan, source: input.source, at, seq }
    },
    get duplicates() {
      return duplicates
    },
    reset() {
      last = null
      duplicates = 0
    },
  }
}
