import { Printer } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { LABEL_FORMATS, useLabelFormat, usePrintLabels, type LabelFormat } from './structure-utils'

export type PrintRequest = { ids: string[]; name: string } | null

/** Label size is picked here (and remembered as the default for next time). */
export function PrintLabelsDialog({ request, onClose }: { request: PrintRequest; onClose: () => void }) {
  const { t } = useI18n()
  const [format, setFormat] = useLabelFormat()
  const { print, busy } = usePrintLabels()
  const n = request?.ids.length ?? 0
  const label = (f: LabelFormat) => (f === 'A4' ? t('wms.structure.labels.a4') : f.replace('x', '×'))

  const go = async () => {
    if (!request) return
    await print(request.ids, format, request.name)
    onClose()
  }

  return (
    <Dialog open={Boolean(request)} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="gap-4 sm:max-w-sm">
        <DialogHeader className="px-5 pt-5">
          <DialogTitle>{t('wms.labels.dialog.title', { n })}</DialogTitle>
          <DialogDescription>{t('wms.labels.dialog.size')}</DialogDescription>
        </DialogHeader>
        <div className="px-5 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('wms.labels.dialog.size')}>
          {LABEL_FORMATS.map((f) => (
            <Button
              key={f}
              type="button"
              variant="ghost"
              role="radio"
              aria-checked={f === format}
              onClick={() => setFormat(f)}
              className={cn(
                'h-14 flex-col gap-0 rounded-xl border-2 font-normal',
                f === format
                  ? 'border-primary bg-primary/[0.05] hover:bg-primary/[0.08]'
                  : 'border-neutral-200 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.04]',
              )}
            >
              <span className="text-[15px] font-semibold tabular-nums">{label(f)}</span>
              <span className="text-[11px] text-neutral-500">{t(f === 'A4' ? 'wms.labels.dialog.sheet' : 'wms.labels.dialog.roll')}</span>
            </Button>
          ))}
        </div>
        <p className="px-5 text-[12px] text-neutral-500">{t('wms.labels.dialog.remember')}</p>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} disabled={!n || busy} onClick={() => void go()}>
            <Printer className="size-4" />
            {t('wms.labels.dialog.print', { n })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
