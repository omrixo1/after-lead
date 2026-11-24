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
import { type AiPublicStatus } from '@/lib/ask-ai-api'
import { useAiStatusQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { getAppLocale, translate } from '@/lib/i18n'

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
  const queryScope = useQueryScope()
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  // The assistant's availability is only requested once the user reaches for it (panel, ⌘J, /app/ai).
  const [requested, setRequested] = useState(false)
  const onFullscreenRoute = location.pathname.startsWith('/app/ai')
  const aiStatusQ = useAiStatusQuery(token, queryScope, open || requested || onFullscreenRoute)
  const status: AiPublicStatus | null = token
    ? (aiStatusQ.data ??
      (aiStatusQ.isError
        ? {
            enabled: false,
            features: { assistant: false, builder: false, insights: false },
            comingSoonMessage: translate(getAppLocale(), 'assistant.comingSoonDefault'),
          }
        : null))
    : null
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

  // Status not loaded yet (never requested): the button still works, it triggers the request.
  const statusUnknown = status === null
  const canOpen = assistantAvailable || statusUnknown

  useEffect(() => {
    if (!statusUnknown && !assistantAvailable && open) {
      setOpen(false)
      setExpanded(false)
    }
  }, [statusUnknown, assistantAvailable, open])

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
      if (!canOpen) return
      if (onFullscreenRoute) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.target as HTMLElement | null)?.isContentEditable) return
      e.preventDefault()
      setRequested(true)
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canOpen, onFullscreenRoute])

  const openPanel = useCallback(() => {
    if (!canOpen || onFullscreenRoute) return
    setRequested(true)
    setOpen(true)
  }, [canOpen, onFullscreenRoute])

  const closePanel = useCallback(() => {
    setOpen(false)
    setExpanded(false)
  }, [])

  const togglePanel = useCallback(() => {
    if (!canOpen || onFullscreenRoute) return
    setRequested(true)
    setOpen((v) => !v)
  }, [canOpen, onFullscreenRoute])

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
