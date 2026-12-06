import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  buildSchemaDriftReport,
  culpritMigrations,
  findMissingColumns,
  findPendingMigrations,
  type DmmfModelLike,
} from './schema-drift'

const models: DmmfModelLike[] = [
  {
    name: 'TenantInventorySettings',
    fields: [
      { name: 'id', kind: 'scalar' },
      { name: 'allowConfirmWithoutParcel', kind: 'scalar' },
      { name: 'tenant', kind: 'object' },
      { name: 'mode', kind: 'enum' },
    ],
  },
  { name: 'Mapped', dbName: 'mapped_tbl', fields: [{ name: 'label', kind: 'scalar', dbName: 'lbl' }] },
]

describe('schema drift helpers', () => {
  it('lists scalar/enum fields without a column and ignores relations', () => {
    const cols = new Set(['TenantInventorySettings.id', 'mapped_tbl.lbl'])
    expect(findMissingColumns(models, cols).map((m) => `${m.table}.${m.column}`)).toEqual([
      'TenantInventorySettings.allowConfirmWithoutParcel',
      'TenantInventorySettings.mode',
    ])
  })

  it('honours @map / @@map names and reports nothing when in sync', () => {
    const cols = new Set([
      'TenantInventorySettings.id',
      'TenantInventorySettings.allowConfirmWithoutParcel',
      'TenantInventorySettings.mode',
      'mapped_tbl.lbl',
    ])
    expect(findMissingColumns(models, cols)).toEqual([])
  })

  it('finds pending migrations and the ones that add a missing column', () => {
    expect(findPendingMigrations(['1_a', '2_b', '3_c'], new Set(['1_a', '3_c']))).toEqual(['2_b'])
    const missing = [{ model: 'M', field: 'f', table: 'T', column: 'allowConfirmWithoutParcel' }]
    const sql = new Map([
      ['2_b', 'ALTER TABLE "T" ADD COLUMN "allowConfirmWithoutParcel" BOOLEAN;'],
      ['3_c', 'ALTER TABLE "T" ADD COLUMN "other" BOOLEAN;'],
    ])
    expect(culpritMigrations(missing, sql)).toEqual(['2_b'])
  })

  it('builds a clear report from a client, or null when in sync', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drift-'))
    mkdirSync(join(dir, '20260101_add_flag'))
    writeFileSync(
      join(dir, '20260101_add_flag', 'migration.sql'),
      'ALTER TABLE "TenantInventorySettings" ADD COLUMN "allowConfirmWithoutParcel" BOOLEAN;',
    )
    const client = (cols: string[]) => ({
      $queryRaw: (async (strings: TemplateStringsArray) => {
        if (strings.join('').includes('information_schema')) {
          return cols.map((c) => ({ table_name: c.split('.')[0], column_name: c.split('.')[1] }))
        }
        return []
      }) as never,
    })
    const report = await buildSchemaDriftReport(
      client(['TenantInventorySettings.id', 'TenantInventorySettings.mode', 'mapped_tbl.lbl']),
      models,
      dir,
    )
    expect(report).toContain('TenantInventorySettings.allowConfirmWithoutParcel')
    expect(report).toContain('20260101_add_flag')
    expect(report).toContain('prisma migrate resolve --applied')
    expect(
      await buildSchemaDriftReport(
        client([
          'TenantInventorySettings.id',
          'TenantInventorySettings.allowConfirmWithoutParcel',
          'TenantInventorySettings.mode',
          'mapped_tbl.lbl',
        ]),
        models,
        dir,
      ),
    ).toBeNull()
  })
})
