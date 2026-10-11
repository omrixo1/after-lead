import { StoreText } from '@/components/StoreText'
import { buildBlockAppearanceStyle } from '@/lib/block-appearance-style'
import { str } from '@/lib/props'
import type { BlockComponentProps } from '@/types'

export function ButtonBlock({ props, theme }: BlockComponentProps) {
  const label = str(props.label, 'Découvrir')
  const url = str(props.url, '#')

  return (
    <a
      href={url}
      className="store-btn store-btn-primary"
      style={buildBlockAppearanceStyle(props, theme)}
      onClick={(e) => e.preventDefault()}
    >
      <StoreText fieldKey="label" props={props} theme={theme}>
        {label}
      </StoreText>
    </a>
  )
}
