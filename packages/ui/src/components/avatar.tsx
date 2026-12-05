import { cn } from '../cn'
import { hashAvatarHue, initialsOf } from '../theme/tokens'

export type AvatarPresence = 'online' | 'pause' | 'offline' | null

const PRESENCE_CLASS: Record<Exclude<AvatarPresence, null>, string> = {
  online: 'bg-emerald-500',
  pause: 'bg-amber-500',
  offline: 'bg-neutral-400',
}

/**
 * Avatar universel : image ou initiales pastel hashées, anneau / présence optionnels.
 */
function Avatar({
  name,
  src,
  size = 'md',
  presence = null,
  ring = false,
  ringTitle,
  className,
}: {
  name: string
  src?: string | null
  size?: 'sm' | 'md' | 'lg' | 'table'
  presence?: AvatarPresence
  ring?: boolean
  ringTitle?: string
  className?: string
}) {
  const hue = hashAvatarHue(name)
  const sizeClass =
    size === 'sm'
      // typography-ignore: icon/badge glyph size
      ? 'size-7 text-[10px]'
      : size === 'lg'
        ? 'size-11 text-heading-lg'
        : size === 'table'
          ? 'size-8 text-body-sm'
          : 'size-9 text-body-sm'
  return (
    <span className={cn('relative inline-flex shrink-0', className)} title={ring ? ringTitle ?? name : name}>
      {src ? (
        <img
          src={src}
          alt=""
          className={cn(
            'rounded-full object-cover',
            sizeClass,
            ring && cn('ring-2 ring-offset-1 ring-offset-white dark:ring-offset-neutral-900', hue.ring),
          )}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            'flex items-center justify-center rounded-full font-medium',
            sizeClass,
            hue.bg,
            hue.text,
            ring && cn('ring-2 ring-offset-1 ring-offset-white dark:ring-offset-neutral-900', hue.ring),
          )}
        >
          {initialsOf(name)}
        </span>
      )}
      {presence ? (
        <span
          aria-hidden
          className={cn(
            'absolute bottom-0 end-0 size-2.5 rounded-full ring-2 ring-white dark:ring-neutral-900',
            PRESENCE_CLASS[presence],
          )}
        />
      ) : null}
    </span>
  )
}

/** Groupe d’avatars chevauchés (+N au-delà de `max`). */
function AvatarGroup({
  people,
  max = 4,
  size = 'sm',
}: {
  people: Array<{ name: string; src?: string | null; presence?: AvatarPresence }>
  max?: number
  size?: 'sm' | 'md'
}) {
  const visible = people.slice(0, max)
  const extra = people.length - visible.length
  return (
    <span className="inline-flex items-center">
      {visible.map((p, i) => (
        <Avatar
          key={`${p.name}-${i}`}
          name={p.name}
          src={p.src}
          size={size}
          presence={p.presence}
          className={cn(i > 0 && '-ms-2', 'rounded-full ring-2 ring-white dark:ring-neutral-900')}
        />
      ))}
      {extra > 0 ? (
        // typography-ignore: icon/badge glyph size
        <span className="-ms-2 flex size-7 items-center justify-center rounded-full bg-neutral-200 text-[10px] font-medium text-neutral-700 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
          +{extra}
        </span>
      ) : null}
    </span>
  )
}

export { Avatar, AvatarGroup }
