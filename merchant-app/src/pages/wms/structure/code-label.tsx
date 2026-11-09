import type { StructureCodeParts, WarehouseRackType } from '@afterlead/shared'
import { formatStructureCode } from '@afterlead/shared'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { PART_COLOR, partLabel } from './code-explain'
import { codeSegments, type CodePart } from './code-parts'

/** Code with coloured parts + the decoded meaning underneath. */
export function DecodedCode({
  rule,
  parts,
  rackType,
  size = 'lg',
  className,
}: {
  rule: string
  parts: StructureCodeParts
  rackType?: WarehouseRackType
  size?: 'md' | 'lg'
  className?: string
}) {
  const { t } = useI18n()
  const segments = codeSegments(rule, parts)
  const decoded = segments.filter((s) => s.part && s.part !== 'zone')
  const values: Record<CodePart, string | number> = {
    zone: parts.zone ?? '',
    aisle: parts.aisle,
    rack: parts.rack,
    level: parts.level,
    bin: parts.bin,
  }
  return (
    <div className={cn('flex flex-col items-center gap-2', className)}>
      <span
        dir="ltr"
        className={cn(
          'font-mono font-bold tracking-wide',
          size === 'lg' ? 'text-[30px] leading-9' : 'text-[18px] leading-6',
        )}
        aria-label={formatStructureCode(rule, parts)}
      >
        {segments.map((s, i) => (
          <span key={i} className={s.part ? PART_COLOR[s.part] : 'text-neutral-400'}>
            {s.text}
          </span>
        ))}
      </span>
      {decoded.length > 1 ? (
        <span className="flex flex-wrap items-center justify-center gap-x-1.5 text-[13px] font-medium">
          {decoded.map((s, i) => (
            <span key={s.part} className="inline-flex items-center gap-1.5">
              {i > 0 ? <span className="text-neutral-300 dark:text-neutral-600">·</span> : null}
              <span className={PART_COLOR[s.part!]}>{t(partLabel(s.part!, rackType), { v: values[s.part!] })}</span>
            </span>
          ))}
        </span>
      ) : null}
    </div>
  )
}
