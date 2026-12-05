import * as React from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'

import { cn } from '../cn'

type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root> & {
  /** `sm` (32×18, pastille 14) pour les tableaux denses. Défaut : 44×24, pastille 20. */
  size?: 'default' | 'sm'
  /** Explique pourquoi le switch est désactivé (infobulle au survol). */
  disabledReason?: string
}

/**
 * Interrupteur canonique @afterlead/ui.
 * - 44×24 (sm : 32×18), pastille blanche 20 (sm : 14) avec ombre douce.
 * - ON = fond accent ; OFF = neutral-300 (dark : neutral-600) ; survol = un cran plus soutenu.
 * - Glissement fluide (220 ms) ; la pastille s'étire sous le doigt/le clic (retour tactile).
 * - Zone de clic élargie (~+6 px) sans changer la mise en page.
 * - RTL : la pastille part du bord droit et glisse vers la gauche.
 * - Anneau de focus clavier ; désactivé = 50 % + curseur interdit ; reduced-motion respecté.
 * - A11y Radix : role="switch", aria-checked, Espace/Entrée natifs.
 */
function Switch({ className, size = 'default', disabledReason, disabled, ...props }: SwitchProps) {
  const sm = size === 'sm'
  const root = (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      disabled={disabled}
      title={disabled && disabledReason ? disabledReason : undefined}
      className={cn(
        'group/switch peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full',
        'shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] transition-[background-color,box-shadow] duration-200 ease-out',
        // Zone de clic élargie (invisible).
        'after:absolute after:-inset-1.5 after:content-[""]',
        'bg-neutral-300 hover:bg-neutral-400 dark:bg-neutral-600 dark:hover:bg-neutral-500',
        'data-[state=checked]:bg-primary data-[state=checked]:hover:bg-primary/90 dark:data-[state=checked]:bg-primary dark:data-[state=checked]:hover:bg-primary/90',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:bg-neutral-300 dark:disabled:hover:bg-neutral-600',
        'motion-reduce:transition-none',
        sm ? 'h-[18px] w-8' : 'h-6 w-11',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none ms-0.5 block rounded-full bg-white',
          'shadow-[0_1px_3px_rgba(0,0,0,0.28),0_0_0_0.5px_rgba(0,0,0,0.04)]',
          'transition-[transform,width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          // Étirement au clic, sans le moindre saut de position (bord opposé fixe).
          sm
            ? 'size-3.5 group-active/switch:w-[18px] data-[state=checked]:translate-x-3.5 data-[state=checked]:group-active/switch:translate-x-2.5 rtl:data-[state=checked]:-translate-x-3.5 rtl:data-[state=checked]:group-active/switch:-translate-x-2.5'
            : 'size-5 group-active/switch:w-6 data-[state=checked]:translate-x-5 data-[state=checked]:group-active/switch:translate-x-4 rtl:data-[state=checked]:-translate-x-5 rtl:data-[state=checked]:group-active/switch:-translate-x-4',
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
