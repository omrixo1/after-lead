import { Printer } from 'lucide-react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'

import { LABEL_FORMATS, type LabelFormat } from './structure-utils'

export function LabelFormatSelect({ value, onChange }: { value: LabelFormat; onChange: (v: LabelFormat) => void }) {
  const { t } = useI18n()
  return (
    <Select value={value} onValueChange={(v) => onChange(v as LabelFormat)}>
      <SelectTrigger size="sm" className="h-8 w-auto gap-1.5" aria-label={t('wms.structure.labels.size')}>
        <Printer className="size-3.5 text-neutral-500" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {LABEL_FORMATS.map((f) => (
          <SelectItem key={f} value={f}>
            {f === 'A4' ? t('wms.structure.labels.a4') : f.replace('x', '×')}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
