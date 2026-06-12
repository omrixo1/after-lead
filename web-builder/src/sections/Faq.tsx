import { ChevronDown } from 'lucide-react'
import { useState } from 'react'

import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import { list, str } from '@/lib/props'
import { cn } from '@/lib/utils'
import type { SectionComponentProps } from '@/types'

export function FaqSection({ props, theme, mode }: SectionComponentProps) {
  const title = str(props.title, 'Questions fréquentes')
  const subtitle = str(props.subtitle)
  const items = list(props.items)
  const shell = buildSectionShell(props, theme)
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={cn(shell.contentClassName, shell.contentAlignClass, 'max-w-3xl')}
       
      >
        <div className="mb-8">
          <StoreText
            fieldKey="title"
            props={props}
            theme={theme}
            as="h2"
            className="store-heading text-2xl font-bold sm:text-3xl"
          >
            {title}
          </StoreText>
          {subtitle ? (
            <StoreText
              fieldKey="subtitle"
              props={props}
              theme={theme}
              as="p"
              className="store-muted mt-2"
            >
              {subtitle}
            </StoreText>
          ) : null}
        </div>
        <div className="divide-y rounded-xl border" style={{ borderColor: 'var(--store-border)' }}>
          {items.map((item, index) => {
            const question = str(item.question)
            const answer = str(item.answer)
            if (!question) return null
            const open = openIndex === index
            return (
              <div key={`${question.slice(0, 24)}-${index}`}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left text-sm font-medium"
                  onClick={(e) => {
                    if (mode === 'editor') {
                      e.preventDefault()
                      return
                    }
                    setOpenIndex(open ? null : index)
                  }}
                >
                  <StoreText
                    fieldKey="question"
                    listKey="items"
                    props={props}
                    theme={theme}
                    as="span"
                  >
                    {question}
                  </StoreText>
                  <ChevronDown
                    className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
                  />
                </button>
                {open ? (
                  <StoreText
                    fieldKey="answer"
                    listKey="items"
                    props={props}
                    theme={theme}
                    as="div"
                    className="store-muted px-4 pb-4 text-sm leading-relaxed"
                  >
                    {answer}
                  </StoreText>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
