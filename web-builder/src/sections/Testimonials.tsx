import { StoreText } from '@/components/StoreText'
import { getBlockEntry } from '@/blocks/registry'
import { buildSectionShell } from '@/lib/appearance-style'
import { bool, num, str } from '@/lib/props'
import { cn } from '@/lib/utils'
import type { SectionComponentProps } from '@/types'

export function TestimonialsSection({
  props,
  blocks,
  theme,
  mode,
  selectedBlockId,
  onSelectBlock,
}: SectionComponentProps) {
  const title = str(props.title, 'Ce que disent nos clients')
  const subtitle = str(props.subtitle)
  const columns = Math.min(3, Math.max(1, Number(str(props.columns, '3')) || 3))
  const showAggregate = bool(props.showAggregate, true)
  const aggregateScore = Math.min(5, Math.max(1, num(props.aggregateScore, 4.9)))
  const reviewCount = str(props.reviewCount, '2 400+')
  const shell = buildSectionShell(props, theme)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={cn(shell.contentClassName, shell.contentAlignClass)}
       
      >
        {showAggregate ? (
          <div className="mb-6 flex flex-wrap items-center justify-center gap-3 text-sm">
            <div className="flex items-center gap-0.5 text-amber-500">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={i < Math.round(aggregateScore) ? 'opacity-100' : 'opacity-25'}>
                  ★
                </span>
              ))}
            </div>
            <StoreText
              fieldKey="aggregateScore"
              props={props}
              theme={theme}
              as="span"
              className="font-semibold"
            >
              {aggregateScore.toFixed(1)}/5
            </StoreText>
            <StoreText
              fieldKey="reviewCount"
              props={props}
              theme={theme}
              as="span"
              className="store-muted"
            >
              ({reviewCount} avis)
            </StoreText>
          </div>
        ) : null}
        <div className="mb-8 text-center">
          <StoreText
            fieldKey="title"
            props={props}
            theme={theme}
            as="h2"
            className="store-heading text-2xl font-bold sm:text-3xl"
            style={{
              fontSize: `calc(var(--store-font-size) * var(--store-heading-scale) * 1.5)`,
            }}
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
        <div
          className="store-testimonials-grid grid gap-4"
          style={{ '--store-testimonials-columns': columns } as React.CSSProperties}
        >
          {blocks.map((block) => {
            const entry = getBlockEntry(block.type)
            if (!entry) return null
            const { Component } = entry
            const selected = mode === 'editor' && selectedBlockId === block.id
            return (
              <div
                key={block.id}
                className={cn('h-full', selected ? 'ring-2 ring-primary ring-offset-2 rounded-xl' : undefined)}
                onClick={
                  mode === 'editor' && onSelectBlock
                    ? (e) => {
                        e.stopPropagation()
                        onSelectBlock(block.id)
                      }
                    : undefined
                }
                role={mode === 'editor' ? 'button' : undefined}
                tabIndex={mode === 'editor' ? 0 : undefined}
              >
                <Component props={block.props} theme={theme} mode={mode} />
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
