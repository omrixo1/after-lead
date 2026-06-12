import type { ReactNode } from 'react'
import { X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type SimpleModalProps = {
  open: boolean
  title: string
  children: ReactNode
  onClose: () => void
  className?: string
}

export function SimpleModal({ open, title, children, onClose, className }: SimpleModalProps) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Fermer"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal
        aria-labelledby="simple-modal-title"
        className={cn(academyCard, 'relative z-10 w-full max-w-md p-5 shadow-xl', className)}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="simple-modal-title" className="text-base font-semibold">
            {title}
          </h2>
          <Button type="button" variant="ghost" size="icon" className="size-8" onClick={onClose}>
            <X className="size-4" aria-hidden />
          </Button>
        </div>
        {children}
      </div>
    </div>
  )
}
