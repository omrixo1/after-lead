import type { CSSProperties, ElementType, ReactNode } from 'react'

import { resolveTextInlineStyle, textStylePrefix } from '@/lib/text-style'
import type { Theme } from '@/types'

type StoreTextProps = {
  fieldKey: string
  listKey?: string
  props: Record<string, unknown>
  theme: Theme
  as?: ElementType
  className?: string
  style?: CSSProperties
  children: ReactNode
}

export function StoreText({
  fieldKey,
  listKey,
  props,
  theme,
  as: Tag = 'span',
  className,
  style,
  children,
}: StoreTextProps) {
  const prefix = textStylePrefix(fieldKey, listKey)
  const textStyle = resolveTextInlineStyle(prefix, props, theme)

  return (
    <Tag className={className} style={{ ...style, ...textStyle }}>
      {children}
    </Tag>
  )
}
