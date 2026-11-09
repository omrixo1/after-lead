/** États html5-qrcode (Html5QrcodeScannerState). */
const SCANNING = 2
const PAUSED = 3

export type Html5ScannerHandle = {
  getState: () => number
  stop: () => Promise<void>
  clear: () => void
}

/**
 * stop() puis clear() uniquement si le scanner tourne ou est en pause.
 * Appel idempotent : NOT_STARTED ne touche pas la lib (elle lève sinon).
 */
export async function releaseHtml5Scanner(scanner: Html5ScannerHandle | null): Promise<void> {
  if (!scanner) return
  let state = -1
  try {
    state = scanner.getState()
  } catch {
    return
  }
  if (state !== SCANNING && state !== PAUSED) return
  try {
    await scanner.stop()
  } catch {
    return
  }
  try {
    scanner.clear()
  } catch {
    /* clear après un stop déjà fait */
  }
}
