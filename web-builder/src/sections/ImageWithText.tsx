import { getBlockEntry } from '@/blocks/registry'
import { BuilderImage } from '@/components/BuilderImage'
import {
  buildSectionShell,
  imageGridAlignClass,
  imageLayoutClasses,
} from '@/lib/appearance-style'
import { cn } from '@/lib/utils'
import { str } from '@/lib/props'
import type { SectionComponentProps } from '@/types'

export function ImageWithTextSection({
  props,
  blocks,
  theme,
  mode,
  selectedBlockId,
  onSelectBlock,
}: SectionComponentProps) {
  const imageUrl = str(props.imageUrl)
  const shell = buildSectionShell(props, theme)
  const layout = imageLayoutClasses(props)

  return (
    <section id={shell.id} className="store-section" style={shell.style}>
      <div
        className={cn(
          shell.contentClassName,
          shell.contentAlignClass,
          'grid gap-8 md:grid-cols-2',
          imageGridAlignClass(props),
        )}
       
      >
        <div className={layout.image}>
          <div
            className="aspect-[4/3] overflow-hidden"
            style={{ borderRadius: 'var(--store-radius)', backgroundColor: 'var(--store-border)' }}
          >
            {imageUrl ? (
              <BuilderImage src={imageUrl} alt="" mode={mode} className="size-full object-cover" />
            ) : (
              <div className="store-muted flex size-full items-center justify-center text-sm">
                Ajoutez une image dans l’inspecteur
              </div>
            )}
          </div>
        </div>
        <div className={`space-y-4 ${layout.text}`}>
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
