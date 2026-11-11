import type { MessageKey } from '@/lib/i18n'
import { STOCK_MOVEMENT_I18N } from '@/lib/stock-movement-messages'
import { createStoredTextLocalizer } from '@/lib/stored-text-i18n'

type MovementMessageKey = keyof typeof STOCK_MOVEMENT_I18N.fr

/** Each FR value is the exact reason the app / API stores on a movement (stored rows stay unchanged). */
const REASON_KEYS = (Object.keys(STOCK_MOVEMENT_I18N.fr) as MovementMessageKey[]).filter((k) =>
  k.startsWith('stock.movementReason.'),
)

/** Movement reason in the UI language when it is a known system reason; free-text reasons unchanged. */
export const localizeMovementReason: (
  reason: string | null | undefined,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) => string = createStoredTextLocalizer({
  dicts: [STOCK_MOVEMENT_I18N.fr, STOCK_MOVEMENT_I18N.en, STOCK_MOVEMENT_I18N.ar],
  keys: REASON_KEYS,
  varPattern: '(.+)',
  aliases: [
    { re: /^import_csv$/i, key: 'stock.movementReason.csvImport' },
    { re: /^transfer→(.+)$/u, key: 'stock.movementReason.transferTo', vars: ['location'] },
    { re: /^transfer←(.+)$/u, key: 'stock.movementReason.transferFrom', vars: ['location'] },
  ],
  mapVar: (value, t) => localizeMovementReason(value, t),
})
