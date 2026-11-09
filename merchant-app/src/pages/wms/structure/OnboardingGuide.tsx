import { Check, Printer, Plus, Rows3, Tag } from 'lucide-react'
import { SurfaceCard, typo } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/** Shown while a warehouse has no structured bins yet: zone → racks → labels. */
export function OnboardingGuide({
  hasZone,
  hasRacks,
  canEdit,
  onAddZone,
  onAddRacks,
  onPrint,
}: {
  hasZone: boolean
  hasRacks: boolean
  canEdit: boolean
  onAddZone: () => void
  onAddRacks: () => void
  onPrint: () => void
}) {
  const { t } = useI18n()
  const steps = [
    {
      icon: Tag,
      title: t('wms.structure.guide.step1.title'),
      body: t('wms.structure.guide.step1.body'),
      done: hasZone,
      action: canEdit ? (
        <Button size="sm" variant="secondary" onClick={onAddZone}>
          <Plus className="size-3.5" />
          {t('wms.structure.zone.add')}
        </Button>
      ) : null,
      optional: true,
    },
    {
      icon: Rows3,
      title: t('wms.structure.guide.step2.title'),
      body: t('wms.structure.guide.step2.body'),
      done: hasRacks,
      action: canEdit ? (
        <Button size="sm" onClick={onAddRacks}>
          <Plus className="size-3.5" />
          {t('wms.structure.action.addRacks')}
        </Button>
      ) : null,
      optional: false,
    },
    {
      icon: Printer,
      title: t('wms.structure.guide.step3.title'),
      body: t('wms.structure.guide.step3.body'),
      done: false,
      action: (
        <Button size="sm" variant="secondary" disabled={!hasRacks} onClick={onPrint}>
          <Printer className="size-3.5" />
          {t('wms.structure.guide.print')}
        </Button>
      ),
      optional: false,
    },
  ]

  return (
    <SurfaceCard className="p-4 md:p-5">
      <h2 className={typo.sectionTitle}>{t('wms.structure.guide.title')}</h2>
      <p className={cn(typo.secondary, 'mt-0.5')}>{t('wms.structure.guide.subtitle')}</p>
      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => {
          const Icon = s.icon
          return (
            <li
              key={s.title}
              className={cn(
                'flex flex-col gap-2 rounded-xl border p-4 transition-colors',
                s.done
                  ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                  : 'border-neutral-200 dark:border-white/10',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full text-[12px] font-semibold',
                    s.done
                      ? 'bg-emerald-600 text-white'
                      : 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200',
                  )}
                >
                  {s.done ? <Check className="size-3.5" /> : i + 1}
                </span>
                <Icon className="size-4 text-neutral-500" />
                <span className="text-[13px] font-semibold">{s.title}</span>
                {s.optional ? (
                  <span className="ms-auto text-[10px] uppercase tracking-wide text-neutral-400">
                    {t('wms.structure.guide.optional')}
                  </span>
                ) : null}
              </div>
              <p className="text-[12px] leading-5 text-neutral-600 dark:text-neutral-300">{s.body}</p>
              {s.action ? <div className="mt-auto pt-1">{s.action}</div> : null}
            </li>
          )
        })}
      </ol>
      <p className="mt-3 rounded-lg bg-neutral-50 px-3 py-2 text-[12px] text-neutral-600 dark:bg-white/[0.04] dark:text-neutral-300">
        {t('wms.structure.guide.example')}
      </p>
    </SurfaceCard>
  )
}
