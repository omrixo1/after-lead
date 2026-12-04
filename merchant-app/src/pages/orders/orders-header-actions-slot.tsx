import { createContext } from 'react'

/** Slot at the end of the Commandes page header (refresh / export / create). */
export const OrdersHeaderActionsSlot = createContext<HTMLElement | null>(null)
