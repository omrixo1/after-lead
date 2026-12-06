import { createContext, useContext, type ReactNode } from 'react'

const RevealOnMountContext = createContext(false)

/**
 * True below a section that has just replaced its skeleton: content mounting there plays its
 * intro (charts reveal). Content painted straight from cache sees false and shows its final state.
 * Nested providers combine: any loading ancestor is enough.
 */
export function RevealOnMountProvider({ value, children }: { value: boolean; children: ReactNode }) {
  const parent = useContext(RevealOnMountContext)
  return <RevealOnMountContext.Provider value={parent || value}>{children}</RevealOnMountContext.Provider>
}

export function useRevealOnMount(): boolean {
  return useContext(RevealOnMountContext)
}
