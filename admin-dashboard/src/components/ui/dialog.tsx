import * as React from 'react'

import { cn } from '@/lib/utils'

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  submitDialogOnEnter,
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalFieldLabel,
  ModalFieldHelp,
  ConfirmModal,
  ConfirmDialog,
} from '@afterlead/ui'

/** Pied de modale console : boutons empilés sur mobile, alignés à droite au-delà. */
export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}
