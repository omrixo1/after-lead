import { ConfirmModal } from './modal'

/**
 * Dialogue de confirmation universel (alias → ConfirmModal).
 * Les libellés sont fournis par l’appelant (i18n de l’app hôte).
 */
function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  confirmLabel: string
  cancelLabel: string
  destructive?: boolean
  loading?: boolean
  onConfirm: () => void
}) {
  return (
    <ConfirmModal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      tone={destructive ? 'danger' : 'default'}
      loading={loading}
      onConfirm={onConfirm}
    />
  )
}

export { ConfirmDialog }
