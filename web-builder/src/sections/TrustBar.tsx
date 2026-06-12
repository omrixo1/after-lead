import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import { list, str } from '@/lib/props'
import { resolveTrustIcon } from '@/lib/trust-icons'
import type { SectionComponentProps } from '@/types'

export function TrustBarSection({ props, theme }: SectionComponentProps) {
  const items = list(props.items)
  const shell = buildSectionShell(props, theme)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={`${shell.contentClassName} ${shell.contentAlignClass}`}
       
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {items.map((item, index) => {
            const label = str(item.label)
            if (!label) return null
            const Icon = resolveTrustIcon(str(item.icon, 'star'))
            return (
              <div
                key={`${label}-${index}`}
                className="flex flex-col items-center gap-2 rounded-xl px-3 py-4 text-center"
                style={{
                  backgroundColor:
                    'color-mix(in srgb, var(--store-surface) 80%, transparent)',
                  borderRadius: 'var(--store-radius)',
                }}
              >
                <Icon className="size-6 text-[var(--store-primary)]" strokeWidth={1.75} />
                <StoreText
                  fieldKey="label"
                  listKey="items"
                  props={props}
                  theme={theme}
                  className="text-xs font-medium leading-snug sm:text-sm"
                >
                  {label}
                </StoreText>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
