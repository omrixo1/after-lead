import { Quote, Star } from 'lucide-react'

import { StoreText } from '@/components/StoreText'
import { buildBlockAppearanceStyle } from '@/lib/block-appearance-style'
import { bool, num, str } from '@/lib/props'
import { cn } from '@/lib/utils'
import { resolveColor } from '@/theme/resolve'
import type { BlockComponentProps } from '@/types'

function authorInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?'
  )
}

export function TestimonialItemBlock({ props, theme }: BlockComponentProps) {
  const quote = str(props.quote, 'Service rapide et livraison fiable.')
  const author = str(props.author, 'Client satisfait')
  const role = str(props.role, 'Tunis')
  const showStars = bool(props.showStars, true)
  const showAvatar = bool(props.showAvatar, true)
  const rating = Math.min(5, Math.max(1, num(props.rating, 5)))

  return (
    <figure
      className="flex h-full flex-col rounded-xl p-5 ring-1"
      style={{
        ...buildBlockAppearanceStyle(props, theme),
        borderRadius: 'var(--store-radius)',
        backgroundColor: resolveColor(
          props.appearanceBackground ?? 'theme:surface',
          theme,
          'theme:surface',
        ),
        borderColor: 'var(--store-border)',
      }}
    >
      <Quote
        className="mb-3 size-5 shrink-0 opacity-25"
        style={{ color: 'var(--store-primary)' }}
        strokeWidth={1.5}
      />
      {showStars ? (
        <div
          className="mb-3 flex gap-0.5"
          style={{ color: 'var(--store-primary)' }}
          aria-label={`${rating} sur 5`}
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Star
              key={i}
              className={cn('size-3.5', i < rating ? 'fill-current' : 'opacity-20')}
              strokeWidth={1.5}
            />
          ))}
        </div>
      ) : null}
      <StoreText
        fieldKey="quote"
        props={props}
        theme={theme}
        as="blockquote"
        className="flex-1 text-sm leading-relaxed"
      >
        « {quote} »
      </StoreText>
      <figcaption className="mt-4 flex items-center gap-3 border-t pt-4" style={{ borderColor: 'var(--store-border)' }}>
        {showAvatar ? (
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--store-primary) 14%, transparent)',
              color: 'var(--store-primary)',
            }}
          >
            {authorInitials(author)}
          </span>
        ) : null}
        <div className="min-w-0 text-left">
          <StoreText
            fieldKey="author"
            props={props}
            theme={theme}
            as="p"
            className="truncate text-sm font-semibold"
          >
            {author}
          </StoreText>
          {role ? (
            <StoreText
              fieldKey="role"
              props={props}
              theme={theme}
              as="p"
              className="store-muted truncate text-xs"
            >
              {role}
            </StoreText>
          ) : null}
        </div>
      </figcaption>
    </figure>
  )
}
