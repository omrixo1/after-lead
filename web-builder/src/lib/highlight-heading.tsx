import type { CSSProperties, ReactNode } from 'react'

/** Met en évidence une phrase dans un titre. */
export function renderHighlightedHeading(
  heading: string,
  highlight: string,
  highlightStyle?: CSSProperties,
): ReactNode {
  const phrase = highlight.trim()
  if (!phrase) return heading

  const lowerHeading = heading.toLowerCase()
  const lowerPhrase = phrase.toLowerCase()
  const idx = lowerHeading.indexOf(lowerPhrase)
  if (idx < 0) return heading

  const before = heading.slice(0, idx)
  const match = heading.slice(idx, idx + phrase.length)
  const after = heading.slice(idx + phrase.length)

  return (
    <>
      {before}
      <span
        className={highlightStyle?.color ? undefined : 'text-[var(--store-primary)]'}
        style={highlightStyle}
      >
        {match}
      </span>
      {after}
    </>
  )
}
