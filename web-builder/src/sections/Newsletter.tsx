import { Mail } from 'lucide-react'

import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import { bool, str } from '@/lib/props'
import { resolveTextInlineStyle } from '@/lib/text-style'
import { resolveColor } from '@/theme/resolve'
import type { SectionComponentProps } from '@/types'

type NewsletterLayout = 'inline' | 'stacked'
type NewsletterStyle = 'banner' | 'card'

function parseLayout(value: unknown): NewsletterLayout {
  return value === 'stacked' ? 'stacked' : 'inline'
}

function parseStyle(value: unknown): NewsletterStyle {
  return value === 'card' ? 'card' : 'banner'
}

export function NewsletterSection({ props, theme }: SectionComponentProps) {
  const title = str(props.title, 'Restez informé')
  const subtitle = str(props.subtitle, 'Recevez nos offres et nouveautés par e-mail.')
  const buttonLabel = str(props.buttonLabel, "S'inscrire")
  const emailPlaceholder = str(props.emailPlaceholder, 'Votre e-mail')
  const layout = parseLayout(props.layout)
  const style = parseStyle(props.style)
  const showIcon = bool(props.showIcon, true)
  const showPrivacyNote = bool(props.showPrivacyNote, true)
  const privacyNote = str(
    props.privacyNote,
    'Pas de spam — désinscription en un clic.',
  )

  const isBanner = style === 'banner'
  const bg = resolveColor(
    props.appearanceBackground ?? (isBanner ? 'theme:primary' : 'theme:background'),
    theme,
    isBanner ? 'theme:primary' : 'theme:background',
  )
  const text = resolveColor(
    props.appearanceText ?? (isBanner ? 'theme:background' : 'theme:text'),
    theme,
    isBanner ? 'theme:background' : 'theme:text',
  )

  const shell = buildSectionShell(props, theme)
  const sectionStyle = isBanner
    ? { ...shell.style, backgroundColor: bg, color: text }
    : shell.style

  const formRowClass =
    layout === 'stacked'
      ? 'flex flex-col gap-2'
      : 'newsletter-form-inline flex flex-col gap-2'

  const inputClass = isBanner
    ? 'h-11 w-full rounded-lg border-0 px-4 text-sm shadow-sm'
    : 'h-11 w-full rounded-lg border px-4 text-sm'

  const inputStyle = isBanner
    ? { backgroundColor: 'var(--store-background)', color: 'var(--store-text)' }
    : { borderColor: 'var(--store-border)', backgroundColor: 'var(--store-background)' }

  const buttonStyle = isBanner
    ? {
        backgroundColor: 'var(--store-background)',
        color: 'var(--store-primary)',
        borderRadius: 'var(--store-radius)',
      }
    : undefined

  const content = (
    <>
      {showIcon ? (
        <div
          className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full"
          style={
            isBanner
              ? {
                  backgroundColor:
                    'color-mix(in srgb, var(--store-background) 18%, transparent)',
                }
              : {
                  backgroundColor:
                    'color-mix(in srgb, var(--store-primary) 12%, transparent)',
                  color: 'var(--store-primary)',
                }
          }
        >
          <Mail className="size-5" strokeWidth={1.75} />
        </div>
      ) : null}
      <StoreText
        fieldKey="title"
        props={props}
        theme={theme}
        as="h2"
        className="store-heading text-2xl font-bold sm:text-3xl"
        style={
          !isBanner
            ? { fontSize: `calc(var(--store-font-size) * var(--store-heading-scale) * 1.35)` }
            : undefined
        }
      >
        {title}
      </StoreText>
      {subtitle ? (
        <StoreText
          fieldKey="subtitle"
          props={props}
          theme={theme}
          as="p"
          className={`mt-2 text-sm ${isBanner ? 'opacity-90' : 'store-muted'}`}
        >
          {subtitle}
        </StoreText>
      ) : null}
      <div className={`mt-6 ${formRowClass}`}>
        <input
          className={inputClass}
          style={{ ...inputStyle, ...resolveTextInlineStyle('emailPlaceholder', props, theme) }}
          type="email"
          placeholder={emailPlaceholder}
          readOnly
        />
        <button
          type="button"
          className={`store-btn h-11 shrink-0 px-6 ${isBanner ? '' : 'store-btn-primary'}`}
          style={buttonStyle}
        >
          <StoreText fieldKey="buttonLabel" props={props} theme={theme}>
            {buttonLabel}
          </StoreText>
        </button>
      </div>
      {showPrivacyNote && privacyNote ? (
        <StoreText
          fieldKey="privacyNote"
          props={props}
          theme={theme}
          as="p"
          className={`mt-3 text-xs ${isBanner ? 'opacity-75' : 'store-muted'}`}
        >
          {privacyNote}
        </StoreText>
      ) : null}
    </>
  )

  return (
    <section
      id={shell.id}
      className="store-section text-center"
      style={sectionStyle}
    >
      <div className={shell.contentClassName}>
        {isBanner ? (
          content
        ) : (
          <div
            className="mx-auto max-w-xl rounded-xl p-6 ring-1 sm:p-8"
            style={{
              borderRadius: 'var(--store-radius)',
              backgroundColor: 'var(--store-surface)',
              borderColor: 'var(--store-border)',
            }}
          >
            {content}
          </div>
        )}
      </div>
    </section>
  )
}
