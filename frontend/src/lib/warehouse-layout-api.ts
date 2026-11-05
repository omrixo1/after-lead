import { apiFetch } from '@/lib/api'
import type { LayoutElementDto, LayoutSnapshotDto } from '@afterlead/shared'

export type WarehouseLayoutBundle = {
  layout: {
    id: string
    warehouseId: string
    namingRule: string
    widthM: number
    heightM: number
    draftVersionId: string | null
    publishedVersionId: string | null
  }
  draft: {
    id: string
    version: number
    status: string
    snapshot: LayoutSnapshotDto
  } | null
  published: {
    id: string
    version: number
    status: string
    snapshot: LayoutSnapshotDto
    publishedAt: string | null
  } | null
  history: Array<{
    id: string
    version: number
    status: string
    note: string | null
    createdAt: string
    publishedAt: string | null
  }>
}

export function fetchWarehouseLayout(token: string, warehouseId: string) {
  return apiFetch<WarehouseLayoutBundle>(`/inventory/wms/warehouses/${warehouseId}/layout`, {
    token,
  })
}

export function saveWarehouseLayoutDraft(
  token: string,
  warehouseId: string,
  body: {
    snapshot: LayoutSnapshotDto
    namingRule?: string
    widthM?: number
    heightM?: number
  },
) {
  return apiFetch<WarehouseLayoutBundle>(`/inventory/wms/warehouses/${warehouseId}/layout/draft`, {
    method: 'PUT',
    token,
    body: JSON.stringify(body),
  })
}

export function previewWarehouseLayout(
  token: string,
  warehouseId: string,
  body: { snapshot: LayoutSnapshotDto; namingRule?: string },
) {
  return apiFetch<{
    namingRule: string
    count: number
    codes: Array<{ code: string; cellKey: string; elementClientKey: string }>
    configErrors: Array<{ elementClientKey: string; message: string }>
    validationIssues: Array<{ code: string; message: string; elementClientKey?: string }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/preview`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function validateWarehouseLayout(
  token: string,
  warehouseId: string,
  body: { snapshot: LayoutSnapshotDto; namingRule?: string },
) {
  return apiFetch<{
    ok: boolean
    issues: Array<{ code: string; message: string; elementClientKey?: string }>
    generated: Array<{ code: string }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/validate`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export type { LayoutElementDto, LayoutSnapshotDto }
