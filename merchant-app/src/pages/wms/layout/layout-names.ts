import type { MessageKey } from '@/lib/i18n'
import { createStoredTextLocalizer } from '@/lib/stored-text-i18n'
import { WMS_LAYOUT_I18N } from '@/lib/wms-layout-messages'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string
type LayoutMessageKey = keyof typeof WMS_LAYOUT_I18N.en

/**
 * Default element names written by the designer, its templates and older versions.
 * Layouts keep the stored value; these are only re-translated for display.
 */
const DEFAULT_NAME_KEYS: LayoutMessageKey[] = [
  'wms.layout.name.storage',
  'wms.layout.name.storageShort',
  'wms.layout.name.mainStorage',
  'wms.layout.name.storageNorth',
  'wms.layout.name.storageSouth',
  'wms.layout.name.entrance',
  'wms.layout.name.wall',
  'wms.layout.name.door',
  'wms.layout.name.column',
  'wms.layout.name.noGo',
  'wms.layout.name.bulk',
  'wms.layout.name.binWall',
  'wms.layout.name.pallet',
  'wms.layout.name.rack',
  'wms.layout.name.storageLetter',
  'wms.layout.name.dock',
  'wms.layout.name.aisle',
]

/** Stored element name in the UI language when it is a known default; custom names unchanged. */
export const localizeLayoutName = createStoredTextLocalizer({
  dicts: [WMS_LAYOUT_I18N.en, WMS_LAYOUT_I18N.fr, WMS_LAYOUT_I18N.ar],
  keys: DEFAULT_NAME_KEYS,
  /** Aisle letters / codes such as `A`, `B2`, `AA12` — never free words. */
  varPattern: '([A-Z]{1,2}\\d{0,3}|\\d{1,3})',
  mapVar: (value) => value.toUpperCase(),
})

/** Name to show for an element: localized default, custom name, or its kind code. */
export function layoutElementLabel(el: { name?: string | null; kind: string }, t: TFn): string {
  return localizeLayoutName(el.name, t) || el.kind
}
