import { FilePpt } from '@phosphor-icons/react/dist/icons/FilePpt'

import { cn } from '@/lib/utils'

type FilePptIconProps = {
  className?: string
}

/** Icône PowerPoint (Phosphor FilePpt — équivalent shadcn / Icon Park). */
export function FilePptIcon({ className }: FilePptIconProps) {
  return (
    <FilePpt
      weight="fill"
      className={cn('size-full shrink-0 text-[#D24726]', className)}
      aria-hidden
    />
  )
}
