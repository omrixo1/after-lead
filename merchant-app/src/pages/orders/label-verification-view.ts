import { bagKindLabel } from '@/pages/wms/handouts/handout-utils'
import { formatAppTime } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'
import type { LabelBatch, LabelScanBag, LabelScanResult } from '@/lib/label-verification-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ScanTone = 'ok' | 'warn' | 'err'

export type ScanView = {
  tone: ScanTone
  /** The big line (what the packer reads). */
  headline: string
  detail?: string
  hint?: string
}

export const ALL_BATCHES = '__all__'

/** « 1057 » from « #1057 » (the UI adds the # itself). */
export function cleanRef(ref: string): string {
  return ref.trim().replace(/^#+/, '')
}

/** « Pack ×2 », « 2 × Unité »… joined with « + ». */
export function bagsFormat(t: T, bags: LabelScanBag[]): string {
  return bags
    .map((b) => {
      const kind = bagKindLabel(t, b.packQty) ?? b.name
      return b.qty > 1 ? `${b.qty} × ${kind}` : kind
    })
    .join(' + ')
}

export function buildScanView(t: T, res: LabelScanResult): ScanView {
  const ref = cleanRef('ref' in res ? res.ref : '')
  switch (res.result) {
    case 'ok': {
      const format = bagsFormat(t, res.bags) || '—'
      const titles = res.titles.join(', ')
      return {
        tone: 'ok',
        headline: titles
          ? t('labelVerify.ok.line', { ref, format, titles })
          : t('labelVerify.ok.lineNoTitle', { ref, format }),
        hint: t('labelVerify.ok.hint'),
      }
    }
    case 'duplicate':
      return {
        tone: 'warn',
        headline: t('labelVerify.dup', { time: formatAppTime(res.scannedAt) }),
        detail: t('labelVerify.dup.ref', { ref }),
      }
    case 'rejected':
      return {
        tone: 'err',
        headline: t(`labelVerify.reject.${res.reason}` as MessageKey, {
          ref,
          stage: res.stage ?? '—',
          batches: (res.batchNumbers ?? []).map((n) => `#${n}`).join(', ') || '—',
        }),
      }
    case 'unknown':
      return {
        tone: 'err',
        headline: t('labelVerify.unknown'),
        detail: t('labelVerify.unknown.code', { code: res.barcode }),
      }
  }
}

export function batchOptionLabel(t: T, b: Pick<LabelBatch, 'number' | 'orderCount' | 'createdAt'>): string {
  return t(b.orderCount === 1 ? 'labelVerify.batch.optionOne' : 'labelVerify.batch.optionMany', {
    number: b.number,
    count: b.orderCount,
    time: formatAppTime(b.createdAt),
  })
}

/** Batch picked on arrival: the one in the URL when it exists, else the last printed, else all. */
export function defaultBatchId(batches: LabelBatch[], fromUrl: string | null): string {
  if (fromUrl && batches.some((b) => b.id === fromUrl)) return fromUrl
  return batches[0]?.id ?? ALL_BATCHES
}

export type SessionCounts = { scanned: number; duplicates: number }

export function bumpSession(prev: SessionCounts, res: LabelScanResult): SessionCounts {
  if (res.result === 'ok') return { ...prev, scanned: prev.scanned + 1 }
  if (res.result === 'duplicate') return { ...prev, duplicates: prev.duplicates + 1 }
  return prev
}
