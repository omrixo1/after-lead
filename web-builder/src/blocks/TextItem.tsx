import { StoreText } from '@/components/StoreText'
import { buildBlockAppearanceStyle } from '@/lib/block-appearance-style'
import { str } from '@/lib/props'
import type { BlockComponentProps } from '@/types'

export function TextItemBlock({ props, theme }: BlockComponentProps) {
  const heading = str(props.heading)
  const body = str(props.body)

  return (
    <div className="store-section" style={buildBlockAppearanceStyle(props, theme)}>
      {heading ? (
        <StoreText
          fieldKey="heading"
          props={props}
          theme={theme}
          as="h3"
          className="store-heading text-lg font-semibold"
        >
          {heading}
        </StoreText>
      ) : null}
      {body ? (
        <StoreText
          fieldKey="body"
          props={props}
          theme={theme}
          as="p"
          className="store-muted mt-2 whitespace-pre-wrap text-sm leading-relaxed"
        >
          {body}
        </StoreText>
      ) : null}
    </div>
  )
}
