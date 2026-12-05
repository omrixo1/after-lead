/** i18n-ignore-file — status chip mapping; copy lives in expedition-messages. */
import type { MessageKey } from '@/lib/i18n'

const MISSING_MARKER = 'Manquant'

export function parcelStatusChip(
 row: {
 status: string
 cancelled?: boolean
 lastError?: string | null
 },
 lotHanded: boolean,
): { key: MessageKey; className: string } {
 if (row.cancelled || row.status === 'CANCELLED') {
 return {
 key: 'exp.parcels.status.cancelled',
 className: 'bg-fill-hover text-ink bg-surface-0 text-ink-disabled',
 }
 }
 if (row.lastError?.includes(MISSING_MARKER)) {
 return {
 key: 'exp.parcels.status.missing',
 className: 'bg-tone-critical text-tone-critical-fg bg-tone-critical-fg/50 text-tone-critical',
 }
 }
 if (row.lastError) {
 return {
 key: 'exp.parcels.status.carrierError',
 className: 'bg-tone-critical text-tone-critical-fg bg-tone-critical-fg/50 text-tone-critical',
 }
 }
 if (row.status === 'DELIVERED' || row.status === 'PAID') {
 return {
 key: 'exp.parcels.status.delivered',
 className: 'bg-tone-info text-tone-info-fg bg-tone-info-fg/50 text-tone-info',
 }
 }
 if (row.status.startsWith('RETURN')) {
 return {
 key: 'exp.parcels.status.return',
 className: 'bg-tone-warning text-tone-warning-fg bg-tone-warning-fg/50 text-tone-warning',
 }
 }
 if (lotHanded || row.status === 'OUT_FOR_DELIVERY' || row.status === 'SHIPPED') {
 return {
 key: 'exp.parcels.status.handed',
 className: 'bg-tone-success text-tone-success-fg bg-tone-success-fg/50 text-tone-success',
 }
 }
 return {
 key: 'exp.parcels.status.toHand',
 className: 'bg-tone-warning text-tone-warning-fg bg-tone-warning-fg/50 text-tone-warning',
 }
}
