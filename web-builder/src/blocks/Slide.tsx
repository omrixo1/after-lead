import { BuilderImage } from '@/components/BuilderImage'
import { StoreText } from '@/components/StoreText'
import { buildBlockAppearanceStyle } from '@/lib/block-appearance-style'
import { str } from '@/lib/props'
import { resolveColor } from '@/theme/resolve'
import type { BlockComponentProps } from '@/types'

export function SlideBlock({ props, theme, mode }: BlockComponentProps) {
  const eyebrow = str(props.eyebrow)
  const heading = str(props.heading, 'Découvrez nos offres')
  const sub = str(props.sub)
  const ctaLabel = str(props.ctaLabel, 'Voir les produits')
  const backgroundImage = str(props.backgroundImage)
  const textColor = resolveColor(
    props.appearanceText ?? 'theme:background',
    theme,
    'theme:background',
  )
  const bgColor = resolveColor(
    props.appearanceBackground ?? 'theme:primary',
    theme,
    'theme:primary',
  )

  const blockStyle = buildBlockAppearanceStyle(props, theme)
  const { maxWidth: _mw, marginInline: _mi, padding: _pad, ...bannerStyle } = blockStyle

  return (
    <div
      className="relative flex w-full min-h-[360px] flex-col items-center justify-center px-[var(--store-space-section-x)] py-14 text-center"
      style={{
        ...bannerStyle,
        backgroundColor: backgroundImage ? undefined : bgColor,
        color: textColor,
        maxWidth: 'none',
        width: '100%',
      }}
    >
      {backgroundImage ? (
        <>
          <BuilderImage
            src={backgroundImage}
            alt=""
            mode={mode}
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-0 bg-black/45" aria-hidden />
        </>
      ) : null}
      <div className="relative z-10 max-w-2xl">
        {eyebrow ? (
          <StoreText
            fieldKey="eyebrow"
            props={props}
            theme={theme}
            as="p"
            className="mb-2 text-xs font-semibold tracking-widest uppercase opacity-90"
          >
            {eyebrow}
          </StoreText>
        ) : null}
        <StoreText
          fieldKey="heading"
          props={props}
          theme={theme}
          as="h2"
          className="store-heading text-3xl font-bold"
          style={{
            fontSize: `calc(var(--store-font-size) * var(--store-heading-scale) * 1.75)`,
          }}
        >
          {heading}
        </StoreText>
        {sub ? (
          <StoreText
            fieldKey="sub"
            props={props}
            theme={theme}
            as="p"
            className="mt-4 text-base opacity-90"
          >
            {sub}
          </StoreText>
        ) : null}
        <button
          type="button"
          className="store-btn mt-8 min-w-40 bg-[var(--store-background)] text-[var(--store-primary)]"
        >
          <StoreText fieldKey="ctaLabel" props={props} theme={theme}>
            {ctaLabel}
          </StoreText>
        </button>
      </div>
    </div>
  )
}
