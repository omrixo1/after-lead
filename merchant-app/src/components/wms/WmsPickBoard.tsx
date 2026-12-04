import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList, PackageSearch } from 'lucide-react'
import {
  DataTable,
  DataTableCell,
  DataTableRow,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  dt,
} from '@afterlead/ui'

import { useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { WmsTaskTable } from '@/components/wms/WmsStation'
import { Button } from '@/components/ui/button'
import { appDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import type { WmsPickBoard as Board, WmsPickBoardTask } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import { wmsTaskStatusLabel } from '@/lib/wms-task-status'

const UNASSIGNED = '__none__'

function orderLabel(task: Pick<WmsPickBoardTask, 'order' | 'id'>): string {
  const ext = task.order?.externalNumber?.replace(/^#/, '')
  return ext ? `#${ext}` : (task.order?.id ?? task.id).slice(-6)
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{children}</h2>
}

/**
 * « Préparation & vagues » : my tasks, every open task of the warehouse with its picker
 * (claim / assign), and orders en préparation that have no pick task yet.
 */
export function WmsPickBoard({
  board,
  meId,
  canClaim,
  canAssign,
  busyId,
  onClaim,
  onAssign,
  onCreateTask,
}: {
  board: Board
  meId: string | null
  canClaim: boolean
  canAssign: boolean
  busyId: string | null
  onClaim: (taskId: string) => void
  onAssign: (taskId: string, userId: string | null) => void
  onCreateTask: (orderId: string) => void
}) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const allChrome = useStickyTableChrome()
  const withoutChrome = useStickyTableChrome()
  const mine = board.tasks.filter((task) => meId && task.assignee?.id === meId)
  const dateFmt = new Intl.DateTimeFormat(appDateLocale(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
  })

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <SectionTitle>{t('wms.st.pickBoard.mine')}</SectionTitle>
        <WmsTaskTable
          label={t('wms.st.pickBoard.mine')}
          empty={t('wms.st.pick.empty')}
          rows={mine.map((row) => ({
            id: row.id,
            to: `/app/wms/pick/${row.id}`,
            title: orderLabel(row),
            status: wmsTaskStatusLabel(t, row.status),
            done: row.done,
            total: row.total,
          }))}
        />
      </section>

      <section className="flex flex-col gap-2">
        <DataTable
          label={t('wms.st.pickBoard.all')}
          density="compact"
          stickyTop={allChrome.stickyTop}
          stickyChromeRef={allChrome.stickyChromeRef}
          stickyChromeStuck={allChrome.stickyChromeStuck}
          stickyAddon={
            <div
              ref={allChrome.toolbarRowRef}
              className="border-b border-surface-border-subtle bg-card px-3 py-2"
            >
              <SectionTitle>{t('wms.st.pickBoard.all')}</SectionTitle>
            </div>
          }
          isEmpty={board.tasks.length === 0}
          empty={
            <EmptyState
              icon={ClipboardList}
              title={t('wms.st.pickBoard.allEmpty')}
              size="compact"
              className="mx-auto max-w-md"
            />
          }
          columns={[
            {
              id: 'order',
              header: t('wms.st.packQueue.col.order'),
              width: '28%',
            },
            { id: 'status', header: t('wms.st.col.status'), width: '16%' },
            {
              id: 'picker',
              header: t('wms.st.pickBoard.col.picker'),
              width: '28%',
            },
            {
              id: 'progress',
              header: t('wms.st.col.progress'),
              width: '12%',
              align: 'end',
            },
            { id: 'action', header: '', width: '16%', align: 'end' },
          ]}
        >
          {board.tasks.map((task) => {
            const isMine = Boolean(meId && task.assignee?.id === meId)
            const takenByOther = task.status === 'IN_PROGRESS' && task.assignee && !isMine
            const pickerKnown = !task.assignee || board.pickers.some((p) => p.id === task.assignee?.id)
            return (
              <DataTableRow
                key={task.id}
                onOpen={isMine ? () => navigate(`/app/wms/pick/${task.id}`) : undefined}
              >
                <DataTableCell>
                  <span className={cn('block font-medium', dt.primary)}>{orderLabel(task)}</span>
                  {task.order?.customerName ? (
                    <span className={cn('block truncate text-xs', dt.secondary)}>
                      {task.order.customerName}
                    </span>
                  ) : null}
                </DataTableCell>
                <DataTableCell className={dt.secondary}>{wmsTaskStatusLabel(t, task.status)}</DataTableCell>
                <DataTableCell>
                  {canAssign ? (
                    <span className="block" onClick={(e) => e.stopPropagation()}>
                      <FilterSelect
                        className="h-8 w-full max-w-56 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs dark:border-white/10 dark:bg-white/[0.04]"
                        value={task.assignee?.id ?? UNASSIGNED}
                        disabled={busyId === task.id}
                        onValueChange={(next) => {
                          const userId = !next || next === UNASSIGNED ? null : next
                          if (userId !== (task.assignee?.id ?? null)) onAssign(task.id, userId)
                        }}
                        aria-label={t('wms.st.pickBoard.col.picker')}
                      >
                        <FilterSelectItem value={UNASSIGNED}>
                          {t('wms.st.pickBoard.unassigned')}
                        </FilterSelectItem>
                        {!pickerKnown && task.assignee ? (
                          <FilterSelectItem value={task.assignee.id}>{task.assignee.name}</FilterSelectItem>
                        ) : null}
                        {board.pickers.map((p) => (
                          <FilterSelectItem key={p.id} value={p.id}>
                            {p.name}
                          </FilterSelectItem>
                        ))}
                      </FilterSelect>
                    </span>
                  ) : (
                    <span className={task.assignee ? dt.primary : dt.secondary}>
                      {task.assignee?.name ?? t('wms.st.pickBoard.unassigned')}
                    </span>
                  )}
                </DataTableCell>
                <DataTableCell align="end" className={dt.nums}>
                  {task.done}/{task.total}
                </DataTableCell>
                <DataTableCell align="end">
                  {isMine ? (
                    <Button asChild size="sm" variant="secondary">
                      <Link to={`/app/wms/pick/${task.id}`}>{t('wms.st.pickBoard.open')}</Link>
                    </Button>
                  ) : canClaim && !takenByOther ? (
                    <Button
                      size="sm"
                      loading={busyId === task.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        onClaim(task.id)
                      }}
                    >
                      {t('wms.st.pickBoard.claim')}
                    </Button>
                  ) : null}
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
      </section>

      {board.ordersWithoutTask.length > 0 ? (
        <section className="flex flex-col gap-2">
          <DataTable
            label={t('wms.st.pickBoard.withoutTask')}
            density="compact"
            stickyTop={withoutChrome.stickyTop}
            stickyChromeRef={withoutChrome.stickyChromeRef}
            stickyChromeStuck={withoutChrome.stickyChromeStuck}
            stickyAddon={
              <div
                ref={withoutChrome.toolbarRowRef}
                className="border-b border-surface-border-subtle bg-card px-3 py-2"
              >
                <SectionTitle>{t('wms.st.pickBoard.withoutTask')}</SectionTitle>
              </div>
            }
            isEmpty={false}
            empty={<EmptyState icon={PackageSearch} title="" size="compact" />}
            columns={[
              {
                id: 'order',
                header: t('wms.st.packQueue.col.order'),
                width: '44%',
              },
              {
                id: 'since',
                header: t('wms.st.pickBoard.col.since'),
                width: '36%',
              },
              { id: 'action', header: '', width: '20%', align: 'end' },
            ]}
          >
            {board.ordersWithoutTask.map((o) => (
              <DataTableRow key={o.id}>
                <DataTableCell>
                  <span className={cn('block font-medium', dt.primary)}>
                    {o.externalNumber ? `#${o.externalNumber.replace(/^#/, '')}` : o.id.slice(-6)}
                  </span>
                  <span className={cn('block truncate text-xs', dt.secondary)}>{o.customerName}</span>
                </DataTableCell>
                <DataTableCell className={cn(dt.secondary, dt.nums)}>
                  {dateFmt.format(new Date(o.updatedAt))}
                </DataTableCell>
                <DataTableCell align="end">
                  {canClaim ? (
                    <Button size="sm" loading={busyId === o.id} onClick={() => onCreateTask(o.id)}>
                      {t('wms.st.pickBoard.createTask')}
                    </Button>
                  ) : null}
                </DataTableCell>
              </DataTableRow>
            ))}
          </DataTable>
        </section>
      ) : null}
    </div>
  )
}
