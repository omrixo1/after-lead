import { Check } from 'lucide-react'

import { BuilderImage } from '@/components/BuilderImage'
import { StoreText } from '@/components/StoreText'
import { EditorFieldHitbox } from '@/editor/EditorFieldHitbox'
import {
  buildSectionShell,
  imageGridAlignClass,
  imageLayoutClasses,
} from '@/lib/appearance-style'
import { renderHighlightedHeading } from '@/lib/highlight-heading'
import { resolveTextInlineStyle } from '@/lib/text-style'
import { bool, list, str } from '@/lib/props'
import { cn } from '@/lib/utils'
import type { SectionComponentProps } from '@/types'

export function RichHeroSection({
  props,
  theme,
  mode,
  selectedFieldKey,
  selectedListIndex,
  onSelectField,
}: SectionComponentProps) {
  const eyebrow = str(props.eyebrow)
  const heading = str(props.heading, 'Votre solution en Tunisie')
  const highlightPhrase = str(props.highlightPhrase)
  const ctaLabel = str(props.ctaLabel, 'Commander maintenant')
  const ctaUrl = str(props.ctaUrl, '#commander')
  const imageUrl = str(props.imageUrl)
  const showBullets = bool(props.showBullets, true)
  const bullets = list(props.bullets)
  const shell = buildSectionShell(props, theme)
  const layout = imageLayoutClasses(props)

  const headingStyle = {
    fontSize: `calc(var(--store-font-size) * var(--store-heading-scale) * 2)`,
  }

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
        <div className={cn('space-y-5', layout.text)}>
          {eyebrow ? (
            <EditorFieldHitbox
              fieldKey="eyebrow"
              mode={mode}
              selected={selectedFieldKey === 'eyebrow'}
              onSelect={onSelectField}
            >
              <StoreText
                fieldKey="eyebrow"
                props={props}
                theme={theme}
                as="p"
                className="text-xs font-semibold uppercase tracking-widest text-[var(--store-primary)]"
              >
                {eyebrow}
              </StoreText>
            </EditorFieldHitbox>
          ) : null}
          <EditorFieldHitbox
            fieldKey="heading"
            mode={mode}
            selected={selectedFieldKey === 'heading'}
            onSelect={onSelectField}
          >
            <StoreText
              fieldKey="heading"
              props={props}
              theme={theme}
              as="h1"
              className="store-heading text-3xl font-bold leading-tight sm:text-4xl"
              style={headingStyle}
            >
              {renderHighlightedHeading(
                heading,
                highlightPhrase,
                resolveTextInlineStyle('highlightPhrase', props, theme),
              )}
            </StoreText>
          </EditorFieldHitbox>
          {showBullets && bullets.length > 0 ? (
            <ul className="space-y-2.5">
              {bullets.map((item, index) => {
                const text = str(item.text)
                if (!text) return null
                return (
                  <li key={`${text.slice(0, 24)}-${index}`} className="flex items-start gap-2.5">
                    <span
                      className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[var(--store-primary)]"
                      style={{
                        backgroundColor:
                          'color-mix(in srgb, var(--store-primary) 14%, transparent)',
                      }}
                    >
                      <Check className="size-3.5" strokeWidth={2.5} />
                    </span>
                    <EditorFieldHitbox
                      fieldKey="bullets"
                      listIndex={index}
                      mode={mode}
                      selected={
                        selectedFieldKey === 'bullets' && selectedListIndex === index
                      }
                      onSelect={onSelectField}
                      as="span"
                      className="text-sm leading-relaxed sm:text-base"
                    >
                      <StoreText
                        fieldKey="text"
                        listKey="bullets"
                        props={props}
                        theme={theme}
                      >
                        {text}
                      </StoreText>
                    </EditorFieldHitbox>
                  </li>
                )
              })}
            </ul>
          ) : null}
          <a
            href={ctaUrl}
            className="store-btn store-btn-primary inline-flex min-w-44"
            onClick={mode === 'editor' ? (e) => e.preventDefault() : undefined}
            onMouseDown={mode === 'editor' ? (e) => e.stopPropagation() : undefined}
          >
            <EditorFieldHitbox
              fieldKey="ctaLabel"
              mode={mode}
              selected={selectedFieldKey === 'ctaLabel'}
              onSelect={onSelectField}
              as="span"
            >
              <StoreText fieldKey="ctaLabel" props={props} theme={theme}>
                {ctaLabel}
              </StoreText>
            </EditorFieldHitbox>
          </a>
        </div>
        <EditorFieldHitbox
          fieldKey="imageUrl"
          mode={mode}
          selected={selectedFieldKey === 'imageUrl'}
          onSelect={onSelectField}
          className={layout.image}
        >
          <div
            className="aspect-[4/5] overflow-hidden sm:aspect-[5/6]"
            style={{ borderRadius: 'var(--store-radius)', backgroundColor: 'var(--store-border)' }}
          >
            {imageUrl ? (
              <BuilderImage src={imageUrl} alt="" mode={mode} className="size-full object-cover" />
            ) : (
              <div className="store-muted flex size-full items-center justify-center text-sm">
                Image hero
              </div>
            )}
          </div>
        </EditorFieldHitbox>
      </div>
    </section>
  )
}
