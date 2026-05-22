import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import {
  createChannelMapping,
  deleteChannelMapping,
  listChannelMappings,
} from '@/lib/inventory-api'

export function InventoryChannelMappingsPanel({
  token,
  inventoryItemId,
}: {
  token: string
  inventoryItemId: string
}) {
  const queryClient = useQueryClient()
  const [channelType, setChannelType] = useState('SHOPIFY')
  const [variantId, setVariantId] = useState('')
  const [sku, setSku] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mappingsQ = useQuery({
    queryKey: ['inventory', 'mappings', inventoryItemId],
    queryFn: () => listChannelMappings(token, inventoryItemId),
    enabled: !!token && !!inventoryItemId,
  })

  const createMut = useMutation({
    mutationFn: () =>
      createChannelMapping(token, {
        inventoryItemId,
        channelType: channelType.trim() || 'SHOPIFY',
        sourceVariantId: variantId.trim(),
        channelSku: sku.trim() || undefined,
      }),
    onSuccess: () => {
      setVariantId('')
      setSku('')
      setError(null)
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'mappings', inventoryItemId] })
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Création impossible.'),
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteChannelMapping(token, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'mappings', inventoryItemId] })
    },
  })

  const rows = mappingsQ.data ?? []

  return (
    <div className="space-y-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
      <h4 className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Canaux connectés</h4>
      {mappingsQ.isPending ? (
        <p className="text-xs text-muted-foreground">Chargement…</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">Aucun mapping canal pour cet article.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((m) => (
            <li
              key={m.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {m.channelType} · variant {m.sourceVariantId}
                  {m.channelSku ? ` · SKU ${m.channelSku}` : ''}
                </p>
                <p className="text-muted-foreground">{m.isActive ? 'Actif' : 'Inactif'}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate(m.id)}
                aria-label="Supprimer le mapping"
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={channelType}
            onChange={(e) => setChannelType(e.target.value)}
            placeholder="Canal (SHOPIFY)"
            className="h-8 text-xs"
          />
          <Input
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            placeholder="ID variante canal"
            className="h-8 text-xs"
          />
        </div>
        <Input
          value={sku}
          onChange={(e) => setSku(e.target.value)}
          placeholder="SKU canal (optionnel)"
          className="h-8 text-xs"
        />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8"
          disabled={!variantId.trim() || createMut.isPending}
          onClick={() => createMut.mutate()}
        >
          {createMut.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
          Ajouter mapping
        </Button>
      </div>
    </div>
  )
}
