import { useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { OrdersHeaderActionsSlot } from '@/pages/orders/orders-header-actions-slot'

export { OrdersHeaderActionsSlot } from '@/pages/orders/orders-header-actions-slot'

/**
 * Page actions for Commandes — portals into the 56px header when inside the workspace.
 */
export function OrdersHeaderActions({
  children,
  fallbackClassName,
}: {
  children: ReactNode
  fallbackClassName?: string
}) {
  const slot = useContext(OrdersHeaderActionsSlot)
  if (slot) return createPortal(children, slot)
  return <div className={fallbackClassName}>{children}</div>
}
