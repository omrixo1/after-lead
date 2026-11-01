import { Navigate } from 'react-router-dom'

/** Ancienne route WMS — fusionnée dans Produits → Entrepôts & emplacements. */
export function WmsLocationsPage() {
  return <Navigate to="/app/products/locations" replace />
}
