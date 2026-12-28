import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { fetchPackTemplates } from '@/lib/wms-handout-api'

export type UnblockDialogKind = 'pick_template' | 'create_template' | 'shelf_release'

export type UnblockLine = { variantId: string; qty: number; name: string }

export function OrderUnblockDialogs({
  kind,
  token,
  lines,
  busy,
  onClose,
  onPick,
  onCreate,
  onShelf,
}: {
  kind: UnblockDialogKind | null
  token: string | null
  lines: UnblockLine[]
  busy: boolean
  onClose: () => void
  onPick: (templateId: string) => void
  onCreate: (body: { name: string; lines: Array<{ variantId: string; qty: number }> }) => void
  onShelf: (reason: string) => void
}) {
  const { t } = useI18n()
  const scope = useQueryScope()
  const templatesQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'templates', 'active') : ['orders', 'handouts', 'templates', 'off'],
    queryFn: () => fetchPackTemplates(token!),
    enabled: Boolean(token && scope && kind === 'pick_template'),
  })
  const [templateId, setTemplateId] = useState('')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')

  useEffect(() => {
    setTemplateId('')
    setReason('')
    setName(lines.map((l) => t('orders.unblock.line', { qty: l.qty, name: l.name })).join(' + '))
  }, [kind, lines, t])

  const templates = templatesQ.data ?? []
  const canCreate = lines.some((l) => l.variantId && l.qty > 0)
  const title =
    kind === 'pick_template'
      ? t('orders.unblock.pickTitle')
      : kind === 'create_template'
        ? t('orders.unblock.createTitle')
        : t('orders.unblock.shelfTitle')
  const hint =
    kind === 'pick_template'
      ? t('orders.unblock.pickHint')
      : kind === 'create_template'
        ? t('orders.unblock.createHint')
        : t('orders.unblock.shelfHint')

  return (
    <Modal open={Boolean(kind)} onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalContent>
        <ModalHeader title={title} description={hint} onClose={onClose} />
        <ModalBody className="space-y-3">
          {kind === 'pick_template' ? (
            templates.length ? (
              <div className="max-h-64 space-y-1 overflow-auto">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-start text-body-md ${
                      templateId === tpl.id ? 'bg-primary-soft text-primary' : 'hover:bg-fill-hover'
                    }`}
                  >
                    <span>{tpl.name}</span>
                    <span className="text-body-sm text-content-secondary">{tpl.code}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-body-md text-content-secondary">{t('orders.unblock.emptyTemplates')}</p>
            )
          ) : null}
          {kind === 'create_template' ? (
            <>
              <label className="block space-y-1">
                <span className="text-body-sm text-content-secondary">{t('orders.unblock.createName')}</span>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <ul className="space-y-1 text-body-md">
                {lines.map((line) => (
                  <li key={line.variantId}>{t('orders.unblock.line', { qty: line.qty, name: line.name })}</li>
                ))}
              </ul>
            </>
          ) : null}
          {kind === 'shelf_release' ? (
            <label className="block space-y-1">
              <span className="text-body-sm text-content-secondary">{t('orders.unblock.reason')}</span>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            disabled={
              busy ||
              (kind === 'pick_template' && !templateId) ||
              (kind === 'create_template' && !canCreate) ||
              (kind === 'shelf_release' && reason.trim().length < 2)
            }
            onClick={() => {
              if (kind === 'pick_template' && templateId) onPick(templateId)
              if (kind === 'create_template') {
                onCreate({
                  name: name.trim(),
                  lines: lines.filter((l) => l.variantId && l.qty > 0).map((l) => ({ variantId: l.variantId, qty: l.qty })),
                })
              }
              if (kind === 'shelf_release') onShelf(reason.trim())
            }}
          >
            {t('orders.unblock.confirm')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
