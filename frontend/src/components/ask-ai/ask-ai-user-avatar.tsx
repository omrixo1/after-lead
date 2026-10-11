import { UserRound } from 'lucide-react'

import { cn } from '@/lib/utils'

function hueFromInitials(initials: string): number {
  let hash = 0
  for (let i = 0; i < initials.length; i += 1) {
    hash = initials.charCodeAt(i) + ((hash << 5) - hash)
  }
  return Math.abs(hash) % 360
}

export function AskAiUserAvatar({
  initials,
  className,
  title,
}: {
  initials: string
  className?: string
  title?: string
}) {
  const safe = (initials.trim().slice(0, 2) || 'U').toUpperCase()
  const hue = hueFromInitials(safe)

  return (
    <span
      title={title}
      className={cn(
        'relative inline-flex size-8 shrink-0 items-center justify-center rounded-full',
        'ring-2 ring-[var(--ask-ai-avatar-ring)] shadow-[0_1px_3px_rgba(15,23,42,0.12)]',
        'dark:shadow-none',
        className,
      )}
      aria-hidden={!title}
    >
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `linear-gradient(145deg, hsl(${hue} 48% 48%) 0%, hsl(${(hue + 28) % 360} 52% 36%) 100%)`,
        }}
      />
      <UserRound
        className="absolute size-4 text-white/25"
        strokeWidth={1.75}
        aria-hidden
      />
      <span className="relative z-[1] text-[11px] font-semibold tracking-tight text-white drop-shadow-sm">
        {safe}
      </span>
    </span>
  )
}
