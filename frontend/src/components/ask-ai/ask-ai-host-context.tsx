import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

type AskAiHostValue = {
  open: boolean
  expanded: boolean
  openPanel: () => void
  closePanel: () => void
  togglePanel: () => void
  setExpanded: (v: boolean) => void
}

const AskAiHostContext = createContext<AskAiHostValue | null>(null)

const STORAGE_KEY = 'afterlead.askAi.open'

export function AskAiHostProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, open ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'j') return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.target as HTMLElement | null)?.isContentEditable) return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openPanel = useCallback(() => setOpen(true), [])
  const closePanel = useCallback(() => {
    setOpen(false)
    setExpanded(false)
  }, [])
  const togglePanel = useCallback(() => setOpen((v) => !v), [])

  const value = useMemo(
    () => ({
      open,
      expanded,
      openPanel,
      closePanel,
      togglePanel,
      setExpanded,
    }),
    [open, expanded, openPanel, closePanel, togglePanel],
  )

  return (
    <AskAiHostContext.Provider value={value}>{children}</AskAiHostContext.Provider>
  )
}

export function useAskAiHost() {
  const ctx = useContext(AskAiHostContext)
  if (!ctx) throw new Error('useAskAiHost must be used within AskAiHostProvider')
  return ctx
}
