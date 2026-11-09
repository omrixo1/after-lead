import { getOrCreatePosDeviceKey } from '@/lib/pos-api'

/** Clé appareil stable pour la session POS. */
export function usePosDeviceKey(): string {
  return typeof window === 'undefined' ? 'ssr' : getOrCreatePosDeviceKey()
}
