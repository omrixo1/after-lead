import { useEffect, useState } from 'react'
import { LayoutTemplate, Loader2 } from 'lucide-react'

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import { listBuiltinSectionVariants } from '@/lib/builtin-section-variants'
import { createBlankVariant } from '@/lib/section-from-variant'
import { fetchSectionVariants } from '@/lib/section-variants-api'
import type { SectionType } from '@/registry'
import type { SectionVariant } from '@/types/section-variant'

type SectionTypeAddSubmenuProps = {
  type: SectionType
  label: string
  icon: React.ComponentType<{ className?: string }>
  onPickVariant: (type: SectionType, variant: SectionVariant) => void
  onBrowseVariants?: (type: SectionType) => void
}

export function SectionTypeAddSubmenu({
  type,
  label,
  icon: Icon,
  onPickVariant,
  onBrowseVariants,
}: SectionTypeAddSubmenuProps) {
  const blankVariant = createBlankVariant(type)
  const builtinVariants = listBuiltinSectionVariants(type)
  const [tenantVariants, setTenantVariants] = useState<SectionVariant[]>([])
  const [loadingTenant, setLoadingTenant] = useState(false)
  const [subOpen, setSubOpen] = useState(false)

  useEffect(() => {
    if (!subOpen) return
    let cancelled = false
    setLoadingTenant(true)
    void fetchSectionVariants(type)
      .then((all) => {
        if (!cancelled) {
          setTenantVariants(all.filter((v) => v.scope === 'tenant'))
        }
      })
      .catch(() => {
        if (!cancelled) setTenantVariants([])
      })
      .finally(() => {
        if (!cancelled) setLoadingTenant(false)
      })
    return () => {
      cancelled = true
    }
  }, [subOpen, type])

  return (
    <DropdownMenuSub open={subOpen} onOpenChange={setSubOpen}>
      <DropdownMenuSubTrigger>
        <Icon className="size-4 text-primary" />
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-72 w-56 overflow-y-auto">
        <DropdownMenuItem onClick={() => onPickVariant(type, blankVariant)}>
          <LayoutTemplate className="size-4" />
          {blankVariant.label}
        </DropdownMenuItem>
        {builtinVariants.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            {builtinVariants.map((variant) => (
              <DropdownMenuItem
                key={variant.id}
                onClick={() => onPickVariant(type, variant)}
              >
                <Icon className="size-4 text-primary/80" />
                <span className="truncate">{variant.label}</span>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {loadingTenant || tenantVariants.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <p className="px-2 py-1 text-[10px] font-medium text-muted-foreground">
              Mes variantes
              {loadingTenant ? (
                <Loader2 className="ml-1 inline size-3 animate-spin" />
              ) : null}
            </p>
            {tenantVariants.map((variant) => (
              <DropdownMenuItem
                key={variant.id}
                onClick={() => onPickVariant(type, variant)}
              >
                <Icon className="size-4 text-primary/80" />
                <span className="truncate">{variant.label}</span>
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
        {onBrowseVariants ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onBrowseVariants(type)}>
              Parcourir la galerie…
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
