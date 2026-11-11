import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { buildLayoutTemplate } from '@/pages/wms/layout/layout-templates'
import { layoutElementLabel, localizeLayoutName } from '@/pages/wms/layout/layout-names'

const tFr = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)
const tEn = (key: MessageKey, vars?: Record<string, string | number>) => translate('en', key, vars)
const tAr = (key: MessageKey, vars?: Record<string, string | number>) => translate('ar', key, vars)

describe('localizeLayoutName', () => {
  it('translates English template defaults stored in existing layouts', () => {
    expect(localizeLayoutName('Rack A', tFr)).toBe('Étagère A')
    expect(localizeLayoutName('Storage area', tFr)).toBe('Zone de stockage')
    expect(localizeLayoutName('Storage', tFr)).toBe('Stockage')
    expect(localizeLayoutName('Storage north', tFr)).toBe('Stockage nord')
    expect(localizeLayoutName('Entrance / dock', tFr)).toBe('Entrée / quai')
    expect(localizeLayoutName('Dock B', tFr)).toBe('Quai B')
    expect(localizeLayoutName('Aisle C4', tFr)).toBe('Allée C4')
  })

  it('translates defaults written in another UI language', () => {
    expect(localizeLayoutName('Étagère B', tEn)).toBe('Rack B')
    expect(localizeLayoutName('Zone de stockage', tEn)).toBe('Storage area')
    expect(localizeLayoutName('رف C', tEn)).toBe('Rack C')
    expect(localizeLayoutName('Mur de casiers', tAr)).toBe('جدار خانات')
  })

  it('keeps custom names and codes unchanged', () => {
    expect(localizeLayoutName('Réserve Sfax', tEn)).toBe('Réserve Sfax')
    expect(localizeLayoutName('R11', tFr)).toBe('R11')
    expect(localizeLayoutName('Storage area 2', tFr)).toBe('Storage area 2')
    expect(localizeLayoutName('Storage room', tFr)).toBe('Storage room')
    expect(localizeLayoutName(null, tFr)).toBe('')
  })

  it('falls back to the kind code when an element has no name', () => {
    expect(layoutElementLabel({ name: '', kind: 'WALL' }, tFr)).toBe('WALL')
  })

  it('templates name elements in the UI language and round-trip to other languages', () => {
    const tpl = buildLayoutTemplate('stockroom', tFr)!
    const names = tpl.snapshot.elements.map((e) => e.name)
    expect(names).toContain('Étagère A')
    expect(names.map((n) => localizeLayoutName(n, tEn))).toEqual(['Storage', 'Entrance / dock', 'Rack A', 'Rack B', 'Rack C'])
  })
})
