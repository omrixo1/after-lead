import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { getAiStatus, type AiPublicStatus } from '@/lib/ask-ai-api'

type AskAiHostValue = {
  open: boolean
  expanded: boolean
  /** null = loading / unknown */
  status: AiPublicStatus | null
  assistantAvailable: boolean
  /** Platform feature on but user denied by tenant AI access. */
  accessDenied: boolean
  scopeLabels: string[]
  /** Path to restore when leaving fullscreen. */
  returnPath: string
  openPanel: () => void
  closePanel: () => void
  togglePanel: () => void
  setExpanded: (v: boolean) => void
  enterFullscreen: (conversationId?: string | null) => void
  exitFullscreen: () => void
}

const AskAiHostContext = createContext<AskAiHostValue | null>(null)

const STORAGE_KEY = 'afterlead.askAi.open'
const RETURN_KEY = 'afterlead.askAi.returnPath'

export function AskAiHostProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [status, setStatus] = useState<AiPublicStatus | null>(null)
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [expanded, setExpanded] = useState(false)
  const returnPathRef = useRef('/app')

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(RETURN_KEY)
      if (stored) returnPathRef.current = stored
    } catch {
      /* ignore */
    }
  }, [])

  const platformAssistant = Boolean(status?.enabled && status?.features.assistant)
  const accessDenied = Boolean(
    status?.enabled && status?.features.assistant && status.accessAllowed === false,
  )
  const assistantAvailable = platformAssistant && !accessDenied
  const scopeLabels = status?.scopeLabels ?? []
  const onFullscreenRoute = location.pathname.startsWith('/app/ai')

  useEffect(() => {
    if (!token) {
      setStatus(null)
      return
    }
    let cancelled = false
    void getAiStatus(token)
      .then((s) => {
        if (!cancelled) setStatus(s)
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            enabled: false,
            features: { assistant: false, builder: false, insights: false },
            comingSoonMessage:
              'L’assistant IA After Lead sera bientôt disponible.',
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (!assistantAvailable && open) {
      setOpen(false)
      setExpanded(false)
    }
  }, [assistantAvailable, open])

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
      if (!assistantAvailable) return
      if (onFullscreenRoute) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.target as HTMLElement | null)?.isContentEditable) return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [assistantAvailable, onFullscreenRoute])

  const openPanel = useCallback(() => {
    if (!assistantAvailable || onFullscreenRoute) return
    setOpen(true)
  }, [assistantAvailable, onFullscreenRoute])

  const closePanel = useCallback(() => {
    setOpen(false)
    setExpanded(false)
  }, [])

  const togglePanel = useCallback(() => {
    if (!assistantAvailable || onFullscreenRoute) return
    setOpen((v) => !v)
  }, [assistantAvailable, onFullscreenRoute])

  const enterFullscreen = useCallback(
    (conversationId?: string | null) => {
      if (!assistantAvailable) return
      const from =
        location.pathname.startsWith('/app/ai')
          ? returnPathRef.current
          : location.pathname + location.search
      returnPathRef.current = from || '/app'
      try {
        sessionStorage.setItem(RETURN_KEY, returnPathRef.current)
      } catch {
        /* ignore */
      }
      setOpen(false)
      setExpanded(false)
      const path = conversationId
        ? `/app/ai/${conversationId}`
        : '/app/ai'
      navigate(path)
    },
    [assistantAvailable, location.pathname, location.search, navigate],
  )

  const exitFullscreen = useCallback(() => {
    const back = returnPathRef.current || '/app'
    navigate(back)
    setOpen(true)
  }, [navigate])

  const value = useMemo(
    () => ({
      open: onFullscreenRoute ? false : open,
      expanded,
      status,
      assistantAvailable,
      accessDenied,
      scopeLabels,
      returnPath: returnPathRef.current,
      openPanel,
      closePanel,
      togglePanel,
      setExpanded,
      enterFullscreen,
      exitFullscreen,
    }),
    [
      open,
      expanded,
      status,
      assistantAvailable,
      accessDenied,
      scopeLabels,
      openPanel,
      closePanel,
      togglePanel,
      enterFullscreen,
      exitFullscreen,
      onFullscreenRoute,
    ],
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
