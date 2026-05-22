import { WarehousesPanel } from '@/components/warehouses/warehouses-panel'

/** Redirigé depuis `/warehouses` ; conservé pour compatibilité route. */
export function WarehousesPage() {
  return <WarehousesPanel variant="page" />
}
