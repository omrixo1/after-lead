import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, ModalBody, ModalContent, ModalFieldLabel, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { previewSeparateChannel, separateChannel, type SeparatePreview } from '@/lib/sales-channels-api'

/**
 * « Séparer en boutique dédiée » — only offered when the channel shares its boutique with other
 * channels. The channel (future orders) moves to a new boutique; past orders stay where they are
 * unless the owner explicitly ticks the history option.
 */
export function SeparateStoreCard({
  channelId,
  onDone,
  onError,
}: {
  channelId: string
  onDone: (message: string) => void
  onError: (message: string) => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [preview, setPreview] = useState<SeparatePreview | null>(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [moveHistory, setMoveHistory] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    // 400 = nothing to separate (alone in its boutique, system channel…): the card stays hidden.
    void previewSeparateChannel(token, channelId)
      .then((res) => {
        if (!cancelled) {
          setPreview(res)
          setName(res.suggestedName)
        }
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [token, channelId])

  if (!preview) return null

  async function run() {
    if (!token || !name.trim()) return
    setBusy(true)
    try {
      const res = await separateChannel(token, channelId, { name: name.trim(), moveHistory })
      setOpen(false)
      onDone(t('channelsUi.separate.done', { count: res.movedOrders }))
    } catch (e) {
      onError(e instanceof Error ? e.message : t('channelsUi.separate.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-200/90 bg-surface-2 p-4 shadow-card dark:border-neutral-800 sm:p-5">
      <h3 className="mb-1 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
        {t('channelsUi.separate.title')}
      </h3>
      <p className="mb-3 text-[12.5px] leading-5 text-neutral-500 dark:text-neutral-400">
        {t('channelsUi.separate.desc', { name: preview.from.name, count: preview.channelsInSource })}
      </p>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t('channelsUi.separate.cta')}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <ModalContent size="sm">
          <ModalHeader
            title={t('channelsUi.separate.title')}
            description={t('channelsUi.separate.confirmDesc')}
            onClose={() => setOpen(false)}
          />
          <ModalBody className="space-y-3">
            <div>
              <ModalFieldLabel htmlFor="separate-store-name">{t('channelsUi.separate.nameLabel')}</ModalFieldLabel>
              <Input id="separate-store-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <label className="flex items-start gap-2 text-[12.5px]">
              <Checkbox checked={moveHistory} onCheckedChange={(v) => setMoveHistory(v === true)} className="mt-0.5" />
              <span>
                <span className="font-medium">{t('channelsUi.separate.moveHistory', { count: preview.historyOrders })}</span>
                <span className="block text-neutral-500 dark:text-neutral-400">{t('channelsUi.separate.moveHistoryHelp')}</span>
              </span>
            </label>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setOpen(false)}
            confirmLabel={t('channelsUi.separate.confirm')}
            confirmLoading={busy}
            confirmDisabled={!name.trim()}
            onConfirm={() => void run()}
          />
        </ModalContent>
      </Dialog>
    </div>
  )
}