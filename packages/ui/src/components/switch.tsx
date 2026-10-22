import * as React from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'

import { cn } from '../cn'

type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root> & {
  /** `sm` (28×16, pastille 12) pour les tableaux denses. Défaut : 36×20, pastille 16. */
  size?: 'default' | 'sm'
  /** Explique pourquoi le switch est désactivé (infobulle au survol). */
  disabledReason?: string
}

/**
 * Interrupteur canonique @afterlead/ui.
 * - 36×20 (sm : 28×16), pastille blanche 16 (sm : 12), transition 150 ms.
 * - ON = fond accent ; OFF = neutral-300 (dark : neutral-600).
 * - Anneau de focus visible ; désactivé = 50 % + curseur interdit.
 * - A11y Radix : role="switch", aria-checked, Espace/Entrée natifs.
 */
function Switch({ className, size = 'default', disabledReason, disabled, ...props }: SwitchProps) {
  const root = (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      disabled={disabled}
      title={disabled && disabledReason ? disabledReason : undefined}
      className={cn(
        'peer inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm'
          ? 'h-4 w-7 bg-neutral-300 dark:bg-neutral-600 data-[state=checked]:bg-primary dark:data-[state=checked]:bg-primary'
          : 'h-5 w-9 bg-neutral-300 dark:bg-neutral-600 data-[state=checked]:bg-primary dark:data-[state=checked]:bg-primary',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.34,1.3,0.64,1)]',
          size === 'sm'
            ? 'size-3 translate-x-0.5 data-[state=checked]:translate-x-[14px]'
            : 'size-4 translate-x-0.5 data-[state=checked]:translate-x-[18px]',
        )}
      />
    </SwitchPrimitive.Root>
  )
  // Le bouton désactivé ne reçoit plus les événements : l'infobulle est
  // portée par l'enveloppe pour rester affichable au survol.
  if (disabled && disabledReason) {
    return (
      <span title={disabledReason} className="inline-flex cursor-not-allowed">
        {root}
      </span>
    )
  }
  return root
}

export { Switch, type SwitchProps }
