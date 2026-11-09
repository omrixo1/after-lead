import { useCallback, useEffect, useRef } from 'react'

const DEBOUNCE_MS = 1500
const INTER_KEY_MS = 80
const MIN_LEN = 3

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return Boolean(el.closest('[contenteditable="true"]'))
}

/**
 * Capture clavier globale style douchette (USB/BT = clavier).
 * Ignore la frappe dans les champs texte. Debounce 1.5s par code.
 */
export function useScanWedge(opts: {
  enabled: boolean
  onScan: (raw: string) => void | Promise<void>
  /** ms — défaut 1500 */
  debounceMs?: number
}) {
  const buf = useRef('')
  const lastKeyAt = useRef(0)
  const lastCodeAt = useRef(new Map<string, number>())
  const onScanRef = useRef(opts.onScan)
  onScanRef.current = opts.onScan
  const debounceMs = opts.debounceMs ?? DEBOUNCE_MS

  const flush = useCallback(
    (raw: string) => {
      const code = raw.trim()
      if (code.length < MIN_LEN) return
      const now = Date.now()
      const prev = lastCodeAt.current.get(code) ?? 0
      if (now - prev < debounceMs) return
      lastCodeAt.current.set(code, now)
      void onScanRef.current(code)
    },
    [debounceMs],
  )

  useEffect(() => {
    if (!opts.enabled) return

    function onKeyDown(e: KeyboardEvent) {
      if (!opts.enabled) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (isTypingTarget(e.target)) return

      const now = Date.now()
      if (now - lastKeyAt.current > INTER_KEY_MS * 4) {
        buf.current = ''
      }
      lastKeyAt.current = now

      if (e.key === 'Enter') {
        if (buf.current) {
          e.preventDefault()
          e.stopPropagation()
          const raw = buf.current
          buf.current = ''
          flush(raw)
        }
        return
      }

      if (e.key.length === 1) {
        buf.current += e.key
        // Anti-buffer infini
        if (buf.current.length > 256) buf.current = buf.current.slice(-128)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [opts.enabled, flush])
}
