import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { ConfirmDialog, type ConfirmTone } from './confirm-dialog'
import { PromptDialog } from './prompt-dialog'

export type ConfirmOptions = {
  title: string
  description?: ReactNode
  consequences?: ReactNode[]
  tone?: ConfirmTone
  confirmLabel: string
  cancelLabel: string
}

export type PromptOptions = {
  title: string
  description?: ReactNode
  label: string
  defaultValue?: string
  placeholder?: string
  confirmLabel: string
  cancelLabel: string
  required?: boolean
  inputType?: 'text' | 'number'
}

export type AlertOptions = {
  title: string
  description?: ReactNode
  confirmLabel: string
}

type ConfirmApi = {
  confirm: (opts: ConfirmOptions) => Promise<boolean>
  prompt: (opts: PromptOptions) => Promise<string | null>
  alert: (opts: AlertOptions) => Promise<void>
}

const ConfirmContext = createContext<ConfirmApi | null>(null)

type ConfirmState = ConfirmOptions & { kind: 'confirm' }
type PromptState = PromptOptions & { kind: 'prompt' }
type AlertState = AlertOptions & { kind: 'alert' }
type DialogState = ConfirmState | PromptState | AlertState | null

/** Host for `useConfirm` / `usePrompt` / `useAlert`. Mount once near the app root. */
function ConfirmProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogState>(null)
  const resolver = useRef<((value: boolean | string | null) => void) | null>(null)

  const close = useCallback((value: boolean | string | null) => {
    resolver.current?.(value)
    resolver.current = null
    setDialog(null)
  }, [])

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = (value) => resolve(value === true)
      setDialog({ kind: 'confirm', ...opts })
    })
  }, [])

  const prompt = useCallback((opts: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      resolver.current = (value) => resolve(typeof value === 'string' ? value : null)
      setDialog({ kind: 'prompt', ...opts })
    })
  }, [])

  const alert = useCallback((opts: AlertOptions) => {
    return new Promise<void>((resolve) => {
      resolver.current = () => resolve()
      setDialog({ kind: 'alert', ...opts })
    })
  }, [])

  const api = useMemo(() => ({ confirm, prompt, alert }), [confirm, prompt, alert])

  return (
    <ConfirmContext.Provider value={api}>
      {children}
      {dialog?.kind === 'confirm' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) close(false)
          }}
          title={dialog.title}
          description={dialog.description}
          consequences={dialog.consequences}
          tone={dialog.tone}
          confirmLabel={dialog.confirmLabel}
          cancelLabel={dialog.cancelLabel}
          onConfirm={() => close(true)}
        />
      ) : null}
      {dialog?.kind === 'prompt' ? (
        <PromptDialog
          open
          onOpenChange={(open) => {
            if (!open) close(null)
          }}
          title={dialog.title}
          description={dialog.description}
          label={dialog.label}
          defaultValue={dialog.defaultValue}
          placeholder={dialog.placeholder}
          confirmLabel={dialog.confirmLabel}
          cancelLabel={dialog.cancelLabel}
          required={dialog.required}
          inputType={dialog.inputType}
          onConfirm={(value) => close(value)}
        />
      ) : null}
      {dialog?.kind === 'alert' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) close(true)
          }}
          title={dialog.title}
          description={dialog.description}
          confirmLabel={dialog.confirmLabel}
          onConfirm={() => close(true)}
        />
      ) : null}
    </ConfirmContext.Provider>
  )
}

function useConfirmApi(): ConfirmApi {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider')
  return ctx
}

/** `if (!(await confirm({...}))) return` */
function useConfirm() {
  return useConfirmApi().confirm
}

function usePrompt() {
  return useConfirmApi().prompt
}

function useAlert() {
  return useConfirmApi().alert
}

export { ConfirmProvider, useConfirm, usePrompt, useAlert }
