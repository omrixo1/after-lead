import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useStoreNav } from '@/context/StoreNavContext'
import { fetchPageContent } from '@/lib/dashboard-api'
import {
  collectSectionAnchors,
  migrateLegacyNavItem,
  navItemTargetLabel,
  serializeHeaderNavItems,
  type HeaderNavItem,
} from '@/lib/nav-link'
import { list } from '@/lib/props'
import { useEditorStore } from '@/store'

type HeaderNavLinkFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
}

function parseNavItemsRaw(values: Record<string, unknown>): HeaderNavItem[] {
  return list(values.navItems).map((row, index) =>
    migrateLegacyNavItem(row as Record<string, unknown>, index),
  )
}

export function HeaderNavLinkFields({ values, onChange }: HeaderNavLinkFieldsProps) {
  const { pages } = useStoreNav()
  const pageContext = useEditorStore((s) => s.pageContext)
  const template = useEditorStore((s) => s.templates.find((t) => t.id === s.activeTemplateId))

  const navItems = parseNavItemsRaw(values)
  const [anchorsByPageRef, setAnchorsByPageRef] = useState<
    Record<string, Array<{ id: string; label: string }>>
  >({})

  const patchItems = (next: HeaderNavItem[]) => {
    onChange({ ...values, navItems: serializeHeaderNavItems(next) })
  }

  const updateItem = (index: number, patch: Partial<HeaderNavItem>) => {
    const next = navItems.map((item, i) => (i === index ? { ...item, ...patch } : item))
    patchItems(next)
  }

  useEffect(() => {
    const refs = [...new Set(navItems.map((item) => item.pageRef).filter(Boolean))]
    if (refs.length === 0) return

    let cancelled = false

    void (async () => {
      for (const pageRef of refs) {
        if (cancelled) return

        const page = pages.find(
          (p) => p.id === pageRef || p.systemKey === pageRef,
        )
        if (!page) continue

        if (pageContext && page.id === pageContext.pageId && template) {
          setAnchorsByPageRef((prev) => ({
            ...prev,
            [pageRef]: collectSectionAnchors(template.sections),
          }))
          continue
        }

        try {
          const payload = await fetchPageContent(page.id, {
            preferDashboardHandshake: false,
          })
          if (cancelled) return
          const t = payload.templates.find((x) => x.id === payload.activeTemplateId)
          setAnchorsByPageRef((prev) => ({
            ...prev,
            [pageRef]: t ? collectSectionAnchors(t.sections) : [],
          }))
        } catch {
          if (!cancelled) {
            setAnchorsByPageRef((prev) => ({ ...prev, [pageRef]: [] }))
          }
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [navItems, pages, pageContext?.pageId, template])

  const pageOptions =
    pages.length > 0
      ? pages.map((p) => ({
          value: p.systemKey ?? p.id,
          label: p.name,
        }))
      : [
          { value: 'home', label: 'Accueil' },
          { value: 'product', label: 'Produit' },
          { value: 'collection', label: 'Collection' },
          { value: 'cart', label: 'Panier' },
        ]

  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground">Liens du menu</Label>
      {pages.length === 0 && pageContext ? (
        <p className="text-[11px] text-muted-foreground">Chargement des pages…</p>
      ) : null}
      {!pageContext ? (
        <p className="rounded-lg border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
          Ouvrez le builder depuis l’ERP pour lier le menu aux pages du site.
        </p>
      ) : null}
      {navItems.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          Aucun lien — l’en-tête affiche uniquement le logo
        </p>
      ) : (
        <div className="space-y-3">
          {navItems.map((item, index) => {
            const anchors = anchorsByPageRef[item.pageRef] ?? []
            return (
              <div
                key={index}
                className="space-y-2 rounded-lg border bg-muted/20 p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <Input
                    value={item.label}
                    placeholder="Libellé"
                    className="min-w-0 flex-1"
                    onChange={(e) => updateItem(index, { label: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-destructive"
                    onClick={() => patchItems(navItems.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select
                    value={item.linkType}
                    onValueChange={(v) =>
                      updateItem(index, {
                        linkType: v === 'anchor' ? 'anchor' : 'page',
                        anchor: v === 'anchor' ? item.anchor ?? anchors[0]?.id : undefined,
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="page">Page</SelectItem>
                      <SelectItem value="anchor">Ancre section</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={item.pageRef || pageOptions[0]?.value}
                    onValueChange={(v) =>
                      updateItem(index, {
                        pageRef: v,
                        anchor:
                          item.linkType === 'anchor'
                            ? (anchorsByPageRef[v]?.[0]?.id ?? item.anchor)
                            : undefined,
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Page" />
                    </SelectTrigger>
                    <SelectContent>
                      {pageOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {item.linkType === 'anchor' ? (
                  anchors.length > 0 ? (
                    <Select
                      value={item.anchor ?? anchors[0]?.id}
                      onValueChange={(v) => updateItem(index, { anchor: v })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Section" />
                      </SelectTrigger>
                      <SelectContent>
                        {anchors.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      Aucune ancre sur cette page — définissez un ID dans Mise en page
                      d’une section.
                    </p>
                  )
                ) : null}
                <p className="text-[10px] text-muted-foreground">
                  → {navItemTargetLabel(item, pages)}
                </p>
              </div>
            )
          })}
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        disabled={!pageContext}
        onClick={() =>
          patchItems([
            ...navItems,
            {
              label: '',
              linkType: 'page',
              pageRef: pages.find((p) => p.systemKey === 'home')?.systemKey ?? 'home',
            },
          ])
        }
      >
        <Plus className="size-4" />
        Ajouter un lien
      </Button>
    </div>
  )
}
