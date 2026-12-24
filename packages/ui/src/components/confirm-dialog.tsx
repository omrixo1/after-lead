import { useEffect, useRef, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'

import { Button } from './button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from './modal'

export type ConfirmTone = 'default' | 'danger'

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  /** Bullet list of what happens if the user confirms. */
  consequences?: ReactNode[]
  confirmLabel: string
  cancelLabel?: string
  /** @deprecated Use `tone="danger"`. */
  destructive?: boolean
  tone?: ConfirmTone
  loading?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
  /** Extra body (reason select, typed confirmation, …). */
  children?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}

/**
 * Confirmation modal: title, description, optional consequence list, Esc / Enter,
 * loading, and focus on Cancel for danger actions.
 */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  consequences,
  confirmLabel,
  cancelLabel,
  destructive = false,
  tone,
  loading = false,
  confirmDisabled = false,
  onConfirm,
  children,
  size = 'sm',
}: ConfirmDialogProps) {
  const danger = (tone ?? (destructive ? 'danger' : 'default')) === 'danger'
  const cancelWrapRef = useRef<HTMLSpanElement>(null)
  const hasBody = children != null || (consequences != null && consequences.length > 0)

  const focusCancel = () => {
    cancelWrapRef.current?.querySelector('button')?.focus()
  }

  useEffect(() => {
    if (!open || !danger) return
    const id = window.setTimeout(focusCancel, 0)
    return () => window.clearTimeout(id)
  }, [open, danger])

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (loading && !next) return
        onOpenChange(next)
      }}
    >
      <ModalContent
        size={size}
        onOpenAutoFocus={(event) => {
          if (!danger) return
          event.preventDefault()
          focusCancel()
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.defaultPrevented) return
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
          const target = event.target
          if (target instanceof HTMLTextAreaElement) return
          if (target instanceof HTMLElement && target.closest('[role="listbox"], [role="combobox"]')) return
          if (danger && target instanceof HTMLElement && target.closest('[data-confirm-cancel]')) {
            event.preventDefault()
            onOpenChange(false)
            return
          }
          if (confirmDisabled || loading) return
          if (danger) return
          event.preventDefault()
          onConfirm()
        }}
      >
        <ModalHeader
          tone={danger ? 'danger' : 'default'}
          icon={danger ? <AlertTriangle className="size-4" strokeWidth={2.25} /> : undefined}
          title={title}
          description={description}
          onClose={() => {
            if (!loading) onOpenChange(false)
          }}
        />
        {hasBody ? (
          <ModalBody className="space-y-3">
            {consequences && consequences.length > 0 ? (
              <ul className="list-disc space-y-1 ps-5 text-body-md text-content-secondary" data-testid="confirm-consequences">
                {consequences.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            ) : null}
            {children}
          </ModalBody>
        ) : null}
        <ModalFooter>
          {cancelLabel ? (
            <span ref={cancelWrapRef}>
              <Button
                type="button"
                variant="secondary"
                size="md"
                data-confirm-cancel=""
                disabled={loading}
                onClick={() => onOpenChange(false)}
              >
                {cancelLabel}
              </Button>
            </span>
          ) : null}
          <Button
            type="button"
            variant={danger ? 'destructive' : 'primary'}
            size="md"
            loading={loading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}

export { ConfirmDialog }
