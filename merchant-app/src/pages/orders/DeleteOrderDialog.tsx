import { useEffect, useState } from 'react'
import { ConfirmDialog, Input } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

export function DeleteOrderDialog({
  open,
  orders,
  busy,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  orders: Array<{ id: string }>
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const expected = orders.length > 1 ? String(orders.length) : (orders[0]?.id ?? '')

  useEffect(() => {
    if (open) setTyped('')
  }, [open])

  const match = typed.trim() === expected

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        orders.length > 1
          ? t('orders.deleteManyTitle', { count: orders.length })
          : t('orders.deleteTitle')
      }
      description={
        orders.length > 1
          ? t('orders.deleteManyBody')
          : t('orders.deleteBody', { id: orders[0]?.id ?? '' })
      }
      tone="danger"
      loading={busy}
      confirmDisabled={!match || busy}
      confirmLabel={t('orders.deleteConfirm')}
      cancelLabel={t('common.cancel')}
      onConfirm={() => {
        if (match) onConfirm()
      }}
    >
      <div>
        <p className="mb-1.5 text-label">
          {orders.length > 1
            ? t('ordersUi.deleteTypeCount', { count: orders.length })
            : t('ordersUi.deleteTypeNumber')}
        </p>
        <Input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          data-testid="delete-order-confirm"
          autoComplete="off"
        />
      </div>
    </ConfirmDialog>
  )
}
