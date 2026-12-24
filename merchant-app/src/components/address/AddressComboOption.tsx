import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Combobox row: same look as the ghost Button options, without per-row layout effects (lists can be 300 long). */
export function AddressComboOption({
  active,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      tabIndex={-1}
      className={cn(
        'flex h-[36px] w-full items-center justify-start gap-2 rounded-[10px] px-[12px] text-start text-field font-normal text-content hover:bg-fill-hover active:bg-fill-active',
        active && 'bg-fill-hover',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
