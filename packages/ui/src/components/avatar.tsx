import { cn } from '../cn'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export type AvatarPresence = 'online' | 'pause' | 'offline' | null

const PRESENCE_CLASS: Record<Exclude<AvatarPresence, null>, string> = {
  online: 'bg-emerald-500',
  pause: 'bg-amber-500',
  offline: 'bg-neutral-400',
}

/**
 * Avatar universel : image ou initiales, point de présence optionnel.
 */
function Avatar({
  name,
  src,
  size = 'md',
  presence = null,
  className,
}: {
  name: string
  src?: string | null
  size?: 'sm' | 'md' | 'lg'
  presence?: AvatarPresence
  className?: string
}) {
  const sizeClass =
    size === 'sm' ? 'size-7 text-[10px]' : size === 'lg' ? 'size-11 text-[15px]' : 'size-9 text-[12px]'
  return (
    <span className={cn('relative inline-flex shrink-0', className)} title={name}>
      {src ? (
        <img src={src} alt="" className={cn('rounded-full object-cover', sizeClass)} />
      ) : (
        <span
          aria-hidden
          className={cn(
            'flex items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground',
            sizeClass,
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
          className={cn(i > 0 && '-ms-2', 'ring-2 ring-white dark:ring-neutral-900 rounded-full')}
        />
      ))}
      {extra > 0 ? (
        <span className="-ms-2 flex size-7 items-center justify-center rounded-full bg-neutral-200 text-[10px] font-semibold text-neutral-700 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
          +{extra}
        </span>
      ) : null}
    </span>
  )
}

export { Avatar, AvatarGroup }
