import { classifyLeadRows, rowsToImport } from './lead-import-classify'
import {
  leadImportLines,
  leadImportProductQuery,
  leadPhoneBlocksImport,
} from './lead-import-dedupe'
import { listLinesSummaryTitle } from './order-list-lines-summary'

describe('lead import duplicates at create time', () => {
  const now = new Date('2026-12-28T16:00:00Z')

  it('blocks an open or last-30-day phone unless duplicates are allowed', () => {
    const recent = [{ status: 'DELIVERED', createdAt: new Date('2026-12-20T00:00:00Z') }]
    const openOld = [{ status: 'PENDING', createdAt: new Date('2026-10-01T00:00:00Z') }]
    const staleClosed = [{ status: 'DELIVERED', createdAt: new Date('2026-11-01T00:00:00Z') }]
    expect(leadPhoneBlocksImport(recent, false, now)).toBe(true)
    expect(leadPhoneBlocksImport(openOld, false, now)).toBe(true)
    expect(leadPhoneBlocksImport(staleClosed, false, now)).toBe(false)
    expect(leadPhoneBlocksImport(recent, true, now)).toBe(false)
    expect(leadPhoneBlocksImport([], false, now)).toBe(false)
  })

  it('re-running the same file creates nothing once those phones exist', () => {
    const file = [
      { phone: '93 386 140', name: 'A' },
      { phone: '93386140', name: 'A again' },
      { phone: '22100187', name: 'B' },
    ]
    const first = classifyLeadRows(file, new Map(), new Set(), now)
    expect(first.map((row) => row.bucket)).toEqual(['valid', 'fileDuplicate', 'valid'])
    expect(rowsToImport(first, false).map((row) => row.phone)).toEqual(['+21693386140', '+21622100187'])

    const existing = new Map([
      [
        '+21693386140',
        [{ id: 'lead-1', externalNumber: '#M1', status: 'PENDING', createdAt: now }],
      ],
      [
        '+21622100187',
        [{ id: 'lead-2', externalNumber: '#M2', status: 'PENDING', createdAt: now }],
      ],
    ])
    const again = classifyLeadRows(file, existing, new Set(), now)
    expect(again.map((row) => row.bucket)).toEqual(['existingDuplicate', 'fileDuplicate', 'existingDuplicate'])
    expect(rowsToImport(again, false)).toEqual([])
  })
})

describe('lead import lines', () => {
  const catalog = [
    {
      id: 'var-1',
      sku: 'SERUM',
      title: '50ml',
      price: 39,
      imageUrl: null,
      requiresShipping: true,
      product: { id: 'prod-1', title: 'Sérum', imageUrl: null },
    },
  ]

  it('creates no lines when neither the row nor the default product is set', () => {
    expect(leadImportProductQuery(null, null)).toBeNull()
    expect(leadImportProductQuery('  ', '')).toBeNull()
    expect(leadImportLines(catalog, null)).toEqual([])
    expect(listLinesSummaryTitle(undefined)).toBe('')
  })

  it('uses the chosen default product and never a placeholder Article', () => {
    const query = leadImportProductQuery(null, 'Sérum')
    const lines = leadImportLines(catalog, query)
    expect(lines).toHaveLength(1)
    expect(lines[0]?.title).toBe('Sérum — 50ml')
    expect(lines[0]?.title).not.toBe('Article')
    expect(listLinesSummaryTitle(lines[0])).toBe('Sérum — 50ml')
  })
})
