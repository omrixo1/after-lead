import { useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Badge, Button, EmptyState, PageHeader, toast } from '@afterlead/ui'
import { IndexTable as DataTable } from '@afterlead/ui'
import { Package } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Input } from '@/components/ui/input'
import { Modal, ModalBody, ModalContent, ModalHeader } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  downloadInternalReleasePdf,
  fetchInternalReleases,
  postInternalRelease,
  type InternalRelease,
} from '@/lib/internal-release-api'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { InternalReleaseForm } from '@/pages/products/InternalReleaseForm'

const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'HANDED_OVER', 'SIGNED', 'RETURNED', 'OVERDUE', 'CANCELLED'] as const

export function InternalReleasesPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { can } = useMyAccess(token)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [unsigned, setUnsigned] = useState<'all' | 'unsigned' | 'overdue'>('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [detail, setDetail] = useState<InternalRelease | null>(null)
  const [signerName, setSignerName] = useState('')
  const [tracking, setTracking] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawing = useRef(false)

  const filters = useMemo(
    () => ({
      q,
      status: status === 'all' ? undefined : status,
      unsigned: unsigned === 'unsigned',
      unsignedOverdue: unsigned === 'overdue',
    }),
    [q, status, unsigned],
  )

  const listQ = useQuery({
    queryKey: scope ? queryKeys.internalReleases.list(scope, filters) : ['internal-releases', 'disabled'],
    queryFn: () => fetchInternalReleases(token!, filters),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
  })

  async function refresh() {
    if (!scope) return
    await qc.invalidateQueries({ queryKey: queryKeys.internalReleases.all(scope) })
  }

  async function act(id: string, action: string, body?: unknown) {
    if (!token) return
    try {
      const row = await postInternalRelease(token, id, action, body)
      setDetail(row)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error && err.message && err.message !== 'pdf' ? err.message : t('common.error'))
    }
  }

  function pointer(e: React.PointerEvent<HTMLCanvasElement>, start: boolean) {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    if (start) {
      drawing.current = true
      ctx.beginPath()
      ctx.moveTo(x, y)
    } else if (drawing.current) {
      ctx.lineTo(x, y)
      ctx.stroke()
    }
  }

  if (listQ.isPending && !listQ.data) {
    return (
      <div className={PAGE_SCROLL_PAD}>
        <TablePageSkeleton columnWidths={['88px', '1.4fr', '1fr', '88px', '96px']} />
      </div>
    )
  }

  const rows = listQ.data?.items ?? []

  return (
    <div className={PAGE_SCROLL_PAD}>
      <PageHeader
        title={t('internalRelease.title')}
        help={t('internalRelease.subtitle')}
        primaryAction={
          can('internal_release.create') ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              {t('internalRelease.new')}
            </Button>
          ) : undefined
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input className="w-64 max-w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('internalRelease.search')} />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-9 w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('internalRelease.filter.all')}</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`internalRelease.status.${s}` as MessageKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={unsigned} onValueChange={(v) => setUnsigned(v as typeof unsigned)}>
          <SelectTrigger className="h-9 w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('internalRelease.filter.all')}</SelectItem>
            <SelectItem value="unsigned">{t('internalRelease.filter.unsigned')}</SelectItem>
            <SelectItem value="overdue">{t('internalRelease.filter.unsignedOverdue')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Package} title={t('internalRelease.empty')} description={t('internalRelease.emptyDesc')} />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          pageSize={50}
          aria-label={t('internalRelease.title')}
          onRowClick={(r) => setDetail(r)}
          columns={[
            { id: 'number', header: t('internalRelease.col.number'), cell: (r) => r.number },
            { id: 'beneficiary', header: t('internalRelease.col.beneficiary'), cell: (r) => r.beneficiaryName },
            {
              id: 'status',
              header: t('internalRelease.col.status'),
              cell: (r) => (
                <span className="inline-flex items-center gap-1">
                  {t(`internalRelease.status.${r.status}` as MessageKey)}
                  {r.unsigned ? <Badge>{t('internalRelease.unsigned')}</Badge> : null}
                </span>
              ),
            },
            { id: 'kind', header: t('internalRelease.col.kind'), cell: (r) => t(`internalRelease.kind.${r.kind}` as MessageKey) },
            { id: 'date', header: t('internalRelease.col.date'), cell: (r) => r.createdAt.slice(0, 10) },
          ]}
        />
      )}

      <Modal open={createOpen} onOpenChange={setCreateOpen}>
        <ModalContent size="lg">
          <ModalHeader title={t('internalRelease.new')} onClose={() => setCreateOpen(false)} />
          <ModalBody>
            <InternalReleaseForm
              token={token}
              onCreated={() => {
                setCreateOpen(false)
                void refresh()
              }}
            />
          </ModalBody>
        </ModalContent>
      </Modal>

      <Modal open={detail != null} onOpenChange={(open) => !open && setDetail(null)}>
        <ModalContent size="lg">
          <ModalHeader title={detail?.number ?? t('internalRelease.title')} onClose={() => setDetail(null)} />
          <ModalBody>
            {detail ? (
              <div className="space-y-3">
                <p className="text-body-md text-content">
                  {detail.beneficiaryName} · {detail.beneficiaryPhone}
                  {detail.organisation ? ` · ${detail.organisation}` : ''}
                </p>
                <p className="text-body-md text-content-secondary">
                  {detail.reason}
                  {detail.campaign ? ` · ${detail.campaign}` : ''}
                </p>
                <ul className="text-body-md text-content">
                  {detail.lines.map((l) => (
                    <li key={l.id}>
                      {l.title} × {l.quantity}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => token && void downloadInternalReleasePdf(token, detail.id, detail.number).catch(() => toast.error(t('common.error')))}>
                    {t('internalRelease.print')}
                  </Button>
                  {can('internal_release.approve') &&
                  (detail.status === 'PENDING_APPROVAL' || detail.status === 'DRAFT') &&
                  detail.requestedByUserId !== user?.id ? (
                    <Button size="sm" onClick={() => void act(detail.id, 'approve')}>
                      {t('internalRelease.approve')}
                    </Button>
                  ) : null}
                  {can('internal_release.handover') && detail.status === 'APPROVED' && detail.handoverMode === 'PICKUP' ? (
                    <Button size="sm" onClick={() => void act(detail.id, 'handover')}>
                      {t('internalRelease.handoverAction')}
                    </Button>
                  ) : null}
                  {can('internal_release.handover') && detail.status === 'APPROVED' && detail.handoverMode === 'CARRIER' ? (
                    <>
                      <Input className="w-40" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder={t('internalRelease.tracking')} />
                      <Button size="sm" onClick={() => void act(detail.id, 'ship', { trackingNumber: tracking })}>
                        {t('internalRelease.ship')}
                      </Button>
                    </>
                  ) : null}
                  {(detail.status === 'DRAFT' || detail.status === 'PENDING_APPROVAL' || detail.status === 'APPROVED') &&
                  (can('internal_release.create') || can('internal_release.approve')) ? (
                    <Button size="sm" variant="secondary" onClick={() => void act(detail.id, 'cancel')}>
                      {t('internalRelease.cancel')}
                    </Button>
                  ) : null}
                  {can('internal_release.handover') &&
                  detail.kind === 'LOAN' &&
                  (detail.status === 'HANDED_OVER' || detail.status === 'SIGNED' || detail.status === 'OVERDUE') ? (
                    <>
                      <Button size="sm" onClick={() => void act(detail.id, 'return', { condition: 'RESTOCK' })}>
                        {t('internalRelease.returnRestock')}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void act(detail.id, 'return', { condition: 'DAMAGED' })}>
                        {t('internalRelease.returnDamaged')}
                      </Button>
                    </>
                  ) : null}
                </div>
                {detail.status === 'HANDED_OVER' || detail.status === 'SIGNED' || detail.status === 'OVERDUE' ? (
                  <div className="space-y-2">
                    <Input value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder={t('internalRelease.signerName')} />
                    <canvas
                      ref={canvasRef}
                      width={480}
                      height={140}
                      className="w-full rounded-md border border-border bg-surface"
                      onPointerDown={(e) => pointer(e, true)}
                      onPointerMove={(e) => pointer(e, false)}
                      onPointerUp={() => {
                        drawing.current = false
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const canvas = canvasRef.current
                          const ctx = canvas?.getContext('2d')
                          if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
                        }}
                      >
                        {t('internalRelease.clearSign')}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          const canvas = canvasRef.current
                          if (!canvas) return
                          void act(detail.id, 'sign', {
                            signerName,
                            mimeType: 'image/png',
                            contentBase64: canvas.toDataURL('image/png'),
                          })
                        }}
                      >
                        {t('internalRelease.saveSign')}
                      </Button>
                      <label className="inline-flex">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (!file || !token) return
                            const reader = new FileReader()
                            reader.onload = () => {
                              void act(detail.id, 'document', {
                                fileName: file.name,
                                mimeType: file.type,
                                contentBase64: String(reader.result ?? ''),
                              })
                            }
                            reader.readAsDataURL(file)
                          }}
                        />
                        <Button size="sm" variant="secondary" type="button" onClick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement)?.click()}>
                          {t('internalRelease.upload')}
                        </Button>
                      </label>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </ModalBody>
        </ModalContent>
      </Modal>
    </div>
  )
}
