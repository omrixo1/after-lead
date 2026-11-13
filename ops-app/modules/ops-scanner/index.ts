import { NativeModule, requireOptionalNativeModule } from 'expo'

/** Broadcast action every hardware scanner is configured to send. */
export const OPS_SCAN_ACTION = 'io.afterlead.ops.SCAN'

export const DATAWEDGE_PROFILE = 'AfterLeadOps'

export type NativeScanEvent = {
  data: string
  labelType: string | null
  aimId: string | null
  source: 'datawedge' | 'honeywell' | 'intent'
}

export type DeviceInfo = { manufacturer: string; model: string; sdkInt: number }

type OpsScannerEvents = { onScan: (event: NativeScanEvent) => void }

declare class OpsScannerNative extends NativeModule<OpsScannerEvents> {
  start(actions: string[]): void
  stop(): void
  deviceInfo(): DeviceInfo
  configureDataWedge(profileName: string, action: string): void
  claimHoneywell(action: string): void
  releaseHoneywell(): void
}

/** null in Expo Go, on web and in Jest: callers fall back to keyboard wedge + camera. */
export const OpsScanner = requireOptionalNativeModule<OpsScannerNative>('OpsScanner')
