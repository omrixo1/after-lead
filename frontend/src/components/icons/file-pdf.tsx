import { FilePdf } from '@phosphor-icons/react/dist/icons/FilePdf'

import { cn } from '@/lib/utils'

type FilePdfIconProps = {
  className?: string
}

/** Icône PDF (Phosphor FilePdf — équivalent shadcn / Icon Park). */
export function FilePdfIcon({ className }: FilePdfIconProps) {
  return (
    <FilePdf
      weight="fill"
      className={cn('size-full shrink-0 text-[#E5252A]', className)}
      aria-hidden
    />
  )
}
