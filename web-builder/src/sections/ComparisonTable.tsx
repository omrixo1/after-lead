import { Check, X } from 'lucide-react'

import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import { bool, list, str } from '@/lib/props'
import type { SectionComponentProps } from '@/types'

function CellValue({ value, positive }: { value: boolean; positive: boolean }) {
  if (value) {
    return (
      <Check
        className={`mx-auto size-5 ${positive ? 'text-emerald-600' : 'text-muted-foreground'}`}
        strokeWidth={2.5}
      />
    )
  }
  return <X className="mx-auto size-5 text-red-500/80" strokeWidth={2.5} />
}

export function ComparisonTableSection({ props, theme }: SectionComponentProps) {
  const title = str(props.title, 'Pourquoi nous choisir ?')
  const criteriaLabel = str(props.criteriaLabel, 'Critère')
  const ourLabel = str(props.ourLabel, 'Nous')
  const theirLabel = str(props.theirLabel, 'Autres')
  const rows = list(props.rows)
  const shell = buildSectionShell(props, theme)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={`${shell.contentClassName} ${shell.contentAlignClass}`}
       
      >
        <StoreText
          fieldKey="title"
          props={props}
          theme={theme}
          as="h2"
          className="store-heading mb-8 text-center text-2xl font-bold sm:text-3xl"
        >
          {title}
        </StoreText>
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--store-border)' }}>
          <table className="w-full min-w-[320px] text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--store-border)' }}>
                <th className="px-4 py-3 text-left font-medium">
                  <StoreText fieldKey="criteriaLabel" props={props} theme={theme}>
                    {criteriaLabel}
                  </StoreText>
                </th>
                <th className="px-4 py-3 text-center font-semibold text-[var(--store-primary)]">
                  <StoreText fieldKey="ourLabel" props={props} theme={theme}>
                    {ourLabel}
                  </StoreText>
                </th>
                <th className="store-muted px-4 py-3 text-center font-medium">
                  <StoreText fieldKey="theirLabel" props={props} theme={theme}>
                    {theirLabel}
                  </StoreText>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const feature = str(row.feature)
                if (!feature) return null
                const us = bool(row.us, true)
                const them = bool(row.them, false)
                return (
                  <tr
                    key={`${feature}-${index}`}
                    className="border-b last:border-b-0"
                    style={{ borderColor: 'var(--store-border)' }}
                  >
                    <td className="px-4 py-3 font-medium">
                      <StoreText
                        fieldKey="feature"
                        listKey="rows"
                        props={props}
                        theme={theme}
                      >
                        {feature}
                      </StoreText>
                    </td>
                    <td className="px-4 py-3">
                      <CellValue value={us} positive />
                    </td>
                    <td className="px-4 py-3">
                      <CellValue value={them} positive={false} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
