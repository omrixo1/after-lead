import { useState } from 'react'

/**
 * Garde la dernière valeur non nulle : un Dialog/Sheet piloté par un état
 * nullable (`prompt ?? null`) reste rempli pendant son animation de sortie.
 *
 *   const shown = useRetainedValue(prompt)
 *   <Dialog open={prompt != null} …>{shown ? … : null}</Dialog>
 */
export function useRetainedValue<T>(value: T | null | undefined): T | null {
  const [retained, setRetained] = useState<T | null>(value ?? null)
  if (value != null && value !== retained) setRetained(value)
  return value ?? retained
}
