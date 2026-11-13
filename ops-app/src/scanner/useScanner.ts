import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { OPS_SCAN_ACTION, OpsScanner, type DeviceInfo } from '../../modules/ops-scanner'
import { createScanPipeline, type ScanEvent, type ScanInput } from './pipeline'

export type UseScannerOptions = {
  onScan: (event: ScanEvent) => void
  enabled?: boolean
  dedupeMs?: number
}

export type UseScanner = {
  /** Feed reads from keyboard wedge, camera or manual entry. */
  push: (input: ScanInput) => void
  nativeAvailable: boolean
  device: DeviceInfo | null
  duplicates: number
}

/**
 * One entry point for every scan source. Native intents (DataWedge, Honeywell, others)
 * are only listened to while the app is in the foreground and `enabled` is true.
 */
export function useScanner({ onScan, enabled = true, dedupeMs }: UseScannerOptions): UseScanner {
  const pipeline = useMemo(() => createScanPipeline({ dedupeMs }), [dedupeMs])
  const onScanRef = useRef(onScan)
  onScanRef.current = onScan
  const [duplicates, setDuplicates] = useState(0)

  const push = useCallback(
    (input: ScanInput) => {
      const event = pipeline.push(input)
      setDuplicates(pipeline.duplicates)
      if (!event) return
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      onScanRef.current(event)
    },
    [pipeline],
  )

  useEffect(() => {
    if (!enabled || !OpsScanner) return
    const scanner = OpsScanner
    const sub = scanner.addListener('onScan', (e) =>
      push({ data: e.data, source: e.source, labelType: e.labelType, aimId: e.aimId }),
    )
    const listen = (active: boolean) => (active ? scanner.start([OPS_SCAN_ACTION]) : scanner.stop())
    listen(AppState.currentState === 'active')
    const appSub = AppState.addEventListener('change', (s) => listen(s === 'active'))
    return () => {
      appSub.remove()
      sub.remove()
      scanner.stop()
    }
  }, [enabled, push])

  const device = useMemo(() => OpsScanner?.deviceInfo() ?? null, [])

  return { push, nativeAvailable: OpsScanner != null, device, duplicates }
}
