import { StoreText } from '@/components/StoreText'
import { getBlockEntry } from '@/blocks/registry'
import { buildSectionShell } from '@/lib/appearance-style'
import { bool, str } from '@/lib/props'
import type { SectionComponentProps } from '@/types'

export function FooterSection({
  props,
  blocks,
  theme,
  mode,
  selectedBlockId,
  onSelectBlock,
}: SectionComponentProps) {
  const copyright = str(props.copyright, '© 2026 Ma Boutique · Tous droits réservés')
  const showSocial = bool(props.showSocial, true)
  const socialLabel = str(
    props.socialLabel,
    'Facebook · Instagram · WhatsApp',
  )

  const shell = buildSectionShell(props, theme)

  return (
    <footer
      id={shell.id}
      className="store-section border-t"
      style={{
        ...shell.style,
        borderColor: 'var(--store-border)',
      }}
    >
      <div
        className={`${shell.contentClassName} flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between`}
       
      >
        <div className="space-y-3">
          <StoreText
            fieldKey="copyright"
            props={props}
            theme={theme}
            as="p"
            className="text-sm opacity-90"
          >
            {copyright}
          </StoreText>
          {showSocial && socialLabel ? (
            <StoreText
              fieldKey="socialLabel"
              props={props}
              theme={theme}
              as="p"
              className="text-xs opacity-70"
            >
              {socialLabel}
            </StoreText>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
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
    </footer>
  )
}
