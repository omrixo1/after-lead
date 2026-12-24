import { useEffect, useId, useState, type ReactNode } from 'react'

import { Input } from './input'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalFieldLabel,
} from './modal'

export type PromptDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  label: string
  defaultValue?: string
  placeholder?: string
  confirmLabel: string
  cancelLabel: string
  required?: boolean
  loading?: boolean
  inputType?: 'text' | 'number'
  onConfirm: (value: string) => void
}

/** Single-field modal that replaces `window.prompt`. */
function PromptDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  defaultValue = '',
  placeholder,
  confirmLabel,
  cancelLabel,
  required = true,
  loading = false,
  inputType = 'text',
  onConfirm,
}: PromptDialogProps) {
  const id = useId()
  const [value, setValue] = useState(defaultValue)
  const [tried, setTried] = useState(false)

  useEffect(() => {
    if (!open) return
    setValue(defaultValue)
    setTried(false)
  }, [open, defaultValue])

  const empty = required && !value.trim()

  function submit() {
    setTried(true)
    if (empty || loading) return
    onConfirm(value.trim())
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (loading && !next) return
        onOpenChange(next)
      }}
    >
      <ModalContent size="sm">
        <ModalHeader
          title={title}
          description={description}
          onClose={() => {
            if (!loading) onOpenChange(false)
          }}
        />
        <ModalBody>
          <ModalFieldLabel htmlFor={id}>{label}</ModalFieldLabel>
          <Input
            id={id}
            type={inputType}
            value={value}
            placeholder={placeholder}
            aria-invalid={tried && empty ? true : undefined}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </ModalBody>
        <ModalFooter
          cancelLabel={cancelLabel}
          onCancel={() => onOpenChange(false)}
          confirmLabel={confirmLabel}
          confirmLoading={loading}
          confirmDisabled={loading}
          onConfirm={submit}
        />
      </ModalContent>
    </Modal>
  )
}

export { PromptDialog }
