import { StoreText } from '@/components/StoreText'
import { getBlockEntry } from '@/blocks/registry'
import { buildSectionShell } from '@/lib/appearance-style'
import { str } from '@/lib/props'
import type { SectionComponentProps } from '@/types'

export function RichTextSection({
  props,
  blocks,
  theme,
  mode,
  selectedBlockId,
  onSelectBlock,
}: SectionComponentProps) {
  const title = str(props.title)
  const shell = buildSectionShell(props, theme)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div className={shell.contentClassName}>
        <div className="mx-auto max-w-3xl space-y-4">
        {title ? (
          <StoreText
            fieldKey="title"
            props={props}
            theme={theme}
            as="h2"
            className="store-heading text-2xl font-bold"
          >
            {title}
          </StoreText>
        ) : null}
        {blocks.map((block) => {
          const entry = getBlockEntry(block.type)
          if (!entry) return null
          const { Component } = entry
          const selected = mode === 'editor' && selectedBlockId === block.id
          return (
            <div
              key={block.id}
              className={selected ? 'ring-2 ring-primary ring-offset-2' : undefined}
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
