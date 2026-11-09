import { describe, expect, it } from 'vitest'

import { codeSegments } from './code-parts'

const parts = { aisle: 'a', rack: 1, level: 2, bin: 3 }

describe('codeSegments', () => {
  it('splits the default rule into aisle / unit / level / place', () => {
    expect(codeSegments('{aisle}-{rack}-{level}-{bin}', parts)).toEqual([
      { text: 'A', part: 'aisle' },
      { text: '-', part: null },
      { text: '01', part: 'rack' },
      { text: '-', part: null },
      { text: '2', part: 'level' },
      { text: '-', part: null },
      { text: '03', part: 'bin' },
    ])
  })

  it('drops an empty zone and its separator, like formatStructureCode', () => {
    const segs = codeSegments('{zone}-{aisle}{rack}.{level}.{bin}', parts)
    expect(segs.map((s) => s.text).join('')).toBe('A01.2.03')
    expect(segs[0]).toEqual({ text: 'A', part: 'aisle' })
  })

  it('keeps the zone code when a zone is set', () => {
    const segs = codeSegments('{zone}-{aisle}-{rack}-{level}-{bin}', { ...parts, zone: 'Réserve' })
    expect(segs[0]).toEqual({ text: 'RES', part: 'zone' })
    expect(segs.map((s) => s.text).join('')).toBe('RES-A-01-2-03')
  })
})
