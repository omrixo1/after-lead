import { useEffect, useMemo, useState } from 'react'
import { Package } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { displayProductTitle } from '@/lib/variant-display'
import { useI18n } from '@/lib/i18n'
import {
  createPack,
  definePack,
  updatePack,
  type PackComponent,
  type PackRow,
} from '@/lib/packs-api'
import { Checkbox } from '@afterlead/ui'
import { ApiError } from '@/lib/api'
import type { VariantSearchHit } from '@/lib/inventory-api'

type DraftComponent = PackComponent & { componentVariantId: string }

export type KitEditorMode = 'define' | 'manual' | 'edit'

/** Shared Catalogue › Kits editor. Product detail « Modifier » opens the same save path. */
export function KitEditorModal({
  open,
  onOpenChange,
  mode,
  editing,
  hostVariant: hostVariantProp,
  boutiques,
  showFree,
  lockHost,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: KitEditorMode
  editing: PackRow | null
  hostVariant?: VariantSearchHit | null
  boutiques: Array<{ id: string; name: string }>
  showFree: boolean
  /** Product detail: the variant is already chosen. */
  lockHost?: boolean
  onSaved: () => void | Promise<void>
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [defineStep, setDefineStep] = useState<1 | 2>(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hostVariant, setHostVariant] = useState<VariantSearchHit | null>(null)
  const [hostSearch, setHostSearch] = useState('')
  const [title, setTitle] = useState('')
  const [boutiqueId, setBoutiqueId] = useState('')
  const [sku, setSku] = useState('')
  const [barcode, setBarcode] = useState('')
  const [price, setPrice] = useState('')
  const [compareAt, setCompareAt] = useState('')
  const [active, setActive] = useState(true)
  const [components, setComponents] = useState<DraftComponent[]>([])
  const [applyPrompt, setApplyPrompt] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [compSearchOpen, setCompSearchOpen] = useState(false)

  const syncedReadonly = Boolean(editing?.syncedFromShopify)

  const hostVariantSearch = useVariantSearch({
    token,
    query: hostSearch,
    minLength: 2,
    enabled: open && mode === 'define' && defineStep === 1 && hostSearch.trim().length >= 2 && !lockHost,
  })
  const hostHits = useMemo(
    () => hostVariantSearch.items.filter((h) => !h.isBundle && !h.isQuantityOffer).slice(0, 8),
    [hostVariantSearch.items],
  )

  const packSearch = useVariantSearch({
    token,
    query: search,
    stockable: true,
    minLength: 2,
    enabled: open && search.trim().length >= 2 && !syncedReadonly,
  })
  const hits = useMemo(
    () =>
      packSearch.items
        .filter(
          (h) =>
            !components.some((c) => c.componentVariantId === h.id) &&
            !h.isBundle &&
            !h.isQuantityOffer &&
            h.id !== (editing?.id ?? hostVariant?.id),
        )
        .slice(0, 8),
    [packSearch.items, components, editing?.id, hostVariant?.id],
  )
  const searchPanelOpen = search.trim().length >= 2 && !syncedReadonly

  useEffect(() => {
    if (!open) return
    setError(null)
    setApplyPrompt(null)
    setSearch('')
    setCompSearchOpen(false)
    setHostSearch('')
    if (mode === 'edit' && editing) {
      setTitle(editing.title)
      setBoutiqueId(editing.boutique?.id ?? boutiques[0]?.id ?? '')
      setSku(editing.sku ?? '')
      setBarcode(editing.barcode ?? '')
      setPrice(String(editing.price))
      setCompareAt(editing.compareAtPrice != null ? String(editing.compareAtPrice) : '')
      setActive(editing.active)
      setComponents(
        editing.components.map((c) => ({
          ...c,
          componentVariantId: c.variantId,
          title: displayProductTitle(c.title, null, c.title || c.sku || ''),
          free: Boolean(c.free),
        })),
      )
      setHostVariant(null)
      setDefineStep(2)
      return
    }
    setTitle('')
    setBoutiqueId(boutiques[0]?.id ?? '')
    setSku('')
    setBarcode('')
    setPrice('')
    setCompareAt('')
    setActive(true)
    setComponents([])
    const host = hostVariantProp ?? null
    setHostVariant(host)
    setDefineStep(mode === 'define' && (lockHost || host) ? 2 : 1)
  }, [open, mode, editing, hostVariantProp, boutiques, lockHost])

  function addComponent(h: VariantSearchHit) {
    setComponents((prev) => [
      ...prev,
      {
        componentVariantId: h.id,
        variantId: h.id,
        qty: 1,
        free: false,
        title: displayProductTitle(h.product.title, h.title),
        sku: h.sku,
        imageUrl: h.imageUrl ?? h.product.imageUrl ?? null,
      },
    ])
    setSearch('')
    setCompSearchOpen(false)
  }

  async function onSave(applyToOpenOrders?: boolean) {
    if (!token || busy) return
    if (components.some((c) => !Number.isFinite(c.qty) || c.qty < 1)) {
      setError(t('packs.needQty'))
      return
    }
    if (
      editing &&
      !syncedReadonly &&
      (editing.openOrderCount ?? 0) > 0 &&
      applyToOpenOrders === undefined
    ) {
      setApplyPrompt(editing.openOrderCount ?? 0)
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (mode === 'define' && !editing) {
        if (!hostVariant) {
          setError(t('packs.needVariant'))
          return
        }
        if (!components.length) {
          setError(t('packs.needComponents'))
          return
        }
        await definePack(token, {
          variantId: hostVariant.id,
          components: components.map((c) => ({
            componentVariantId: c.componentVariantId,
            qty: c.qty,
            free: Boolean(c.free),
          })),
        })
      } else if (mode === 'manual' && !editing) {
        if (!boutiqueId) {
          setError(t('packs.needBrand'))
          return
        }
        if (!title.trim()) {
          setError(t('packs.needVariant'))
          return
        }
        const priceNum = Number(price)
        if (!price.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
          setError(t('packs.needPrice'))
          return
        }
        if (!components.length) {
          setError(t('packs.needComponents'))
          return
        }
        await createPack(token, {
          title: title.trim(),
          boutiqueId,
          sku: sku.trim() || null,
          barcode: barcode.trim() || null,
          price: priceNum,
          compareAtPrice: compareAt.trim() ? Number(compareAt) : null,
          components: components.map((c) => ({
            componentVariantId: c.componentVariantId,
            qty: c.qty,
            free: Boolean(c.free),
          })),
        })
      } else if (editing) {
        const body: Parameters<typeof updatePack>[2] = {
          title: title.trim() || undefined,
          boutiqueId: boutiqueId || undefined,
          sku: sku.trim() || null,
          barcode: barcode.trim() || null,
          active,
        }
        if (price.trim()) body.price = Number(price)
        body.compareAtPrice = compareAt.trim() ? Number(compareAt) : null
        if (!syncedReadonly) {
          if (!components.length) {
            setError(t('packs.needComponents'))
            return
          }
          body.components = components.map((c) => ({
            componentVariantId: c.componentVariantId,
            qty: c.qty,
            free: Boolean(c.free),
          }))
          body.applyToOpenOrders = Boolean(applyToOpenOrders)
        }
        await updatePack(token, editing.id, body)
      }
      setApplyPrompt(null)
      onOpenChange(false)
      await onSaved()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const body = e.body as { openOrderCount?: number } | undefined
        setApplyPrompt(body?.openOrderCount ?? 1)
        return
      }
      setError(e instanceof Error ? e.message : t('packs.error'))
    } finally {
      setBusy(false)
    }
  }

  const modalTitle =
    mode === 'define' && !editing
      ? t('packs.create')
      : mode === 'manual' && !editing
        ? t('packs.createManual')
        : t('packs.edit')

  const modalDesc =
    mode === 'define' && !editing
      ? t('packs.defineDesc')
      : mode === 'manual' || (editing && !editing.hasChannelMapping)
        ? t('packs.formDesc')
        : syncedReadonly
          ? t('packs.syncedReadonly')
          : t('packs.defineDesc')

  function renderComponentRows() {
    return (
      <div className="grid gap-2">
        <ModalFieldLabel>{t('packs.field.components')}</ModalFieldLabel>
        {syncedReadonly ? (
          <p className="text-body-sm text-neutral-500">{t('packs.syncedReadonly')}</p>
        ) : null}
        <ul className="grid gap-1.5">
          {components.map((c) => (
            <li
              key={c.componentVariantId}
              className="flex items-center gap-2 rounded-lg border border-neutral-200 px-2 py-1.5 dark:border-neutral-800"
            >
              {c.imageUrl ? (
                <img src={c.imageUrl} alt="" className="size-8 shrink-0 rounded-md object-cover" />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-400 dark:bg-neutral-800">
                  <Package className="size-3.5" />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-heading-md">
                {displayProductTitle(c.title, null, c.sku || c.componentVariantId.slice(-6))}
              </span>
              <input
                type="number"
                min={1}
                disabled={syncedReadonly}
                aria-label={t('packs.field.componentQty', { name: c.title || c.sku || '' })}
                className="h-8 w-14 rounded-md border border-neutral-200 bg-white px-1.5 text-center dark:border-neutral-700 dark:bg-neutral-900 disabled:opacity-60"
                value={c.qty}
                onChange={(e) => {
                  const raw = Math.floor(Number(e.target.value) || 0)
                  setComponents((prev) =>
                    prev.map((x) =>
                      x.componentVariantId === c.componentVariantId ? { ...x, qty: raw } : x,
                    ),
                  )
                }}
              />
              {showFree ? (
                <label className="inline-flex items-center gap-1 text-body-xs text-content-secondary">
                  <Checkbox
                    disabled={syncedReadonly}
                    checked={Boolean(c.free)}
                    onCheckedChange={(checked) =>
                      setComponents((prev) =>
                        prev.map((x) =>
                          x.componentVariantId === c.componentVariantId
                            ? { ...x, free: checked === true }
                            : x,
                        ),
                      )
                    }
                  />
                  <span title={t('packs.freeHint')}>{t('packs.free')}</span>
                </label>
              ) : null}
              {!syncedReadonly ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t('common.remove')}
                  onClick={() =>
                    setComponents((prev) =>
                      prev.filter((x) => x.componentVariantId !== c.componentVariantId),
                    )
                  }
                >
                  ×
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {!syncedReadonly ? (
          <Popover open={compSearchOpen && searchPanelOpen} onOpenChange={setCompSearchOpen}>
            <PopoverAnchor asChild>
              <input
                type="search"
                name="kit-component-search"
                autoComplete="off"
                className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 text-body-md dark:border-neutral-700 dark:bg-neutral-900"
                placeholder={t('packs.searchProduct')}
                aria-label={t('packs.searchProduct')}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setCompSearchOpen(e.target.value.trim().length >= 2)
                }}
                onFocus={() => {
                  if (search.trim().length >= 2) setCompSearchOpen(true)
                }}
              />
            </PopoverAnchor>
            <PopoverContent
              align="start"
              side="top"
              collisionPadding={12}
              className="w-[var(--radix-popover-trigger-width)] p-0"
              onOpenAutoFocus={(e) => e.preventDefault()}
            >
              <SearchResults
                query={search}
                isPending={packSearch.isPending}
                isFetching={packSearch.isFetching}
                isFetched={packSearch.isFetched}
                itemCount={hits.length}
                isError={packSearch.isError}
                onRetry={() => void packSearch.refetch()}
                rowKind="product"
                listProps={{ className: 'max-h-48 overflow-auto' }}
              >
                {hits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-button hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                      onClick={() => addComponent(h)}
                    >
                      {h.imageUrl || h.product.imageUrl ? (
                        <img
                          src={h.imageUrl || h.product.imageUrl || ''}
                          alt=""
                          className="size-8 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <span className="size-8 shrink-0 rounded-md bg-neutral-100 dark:bg-neutral-800" />
                      )}
                      <span className="min-w-0 truncate">
                        {displayProductTitle(h.product.title, h.title)}
                      </span>
                    </button>
                  </li>
                ))}
              </SearchResults>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>
    )
  }

  return (
    <>
      <Modal open={open} onOpenChange={onOpenChange}>
        <ModalContent size="md">
          <ModalHeader
            icon={<Package className="size-4" strokeWidth={2} />}
            title={modalTitle}
            description={modalDesc}
            onClose={() => onOpenChange(false)}
          />
          <ModalBody>
            {error && open ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </p>
            ) : null}

            {mode === 'edit' && (editing?.oldCompositionParcels ?? 0) > 0 ? (
              <p
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
                data-testid="pack-old-composition"
              >
                {t('packs.oldCompositionParcels', { n: editing!.oldCompositionParcels ?? 0 })}
              </p>
            ) : null}

            {mode === 'define' && !editing && defineStep === 1 ? (
              <div className="grid gap-2">
                <ModalFieldLabel>{t('packs.defineStep1')}</ModalFieldLabel>
                {hostVariant ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 dark:border-neutral-800">
                    <span className="min-w-0 truncate text-heading-md">
                      {displayProductTitle(hostVariant.product.title, hostVariant.title)}
                    </span>
                    {lockHost ? null : (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setHostVariant(null)}>
                        ×
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="search"
                      autoComplete="off"
                      className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 text-body-md dark:border-neutral-700 dark:bg-neutral-900"
                      placeholder={t('packs.defineSearch')}
                      aria-label={t('packs.defineSearch')}
                      value={hostSearch}
                      onChange={(e) => setHostSearch(e.target.value)}
                      autoFocus
                    />
                    {hostSearch.trim().length >= 2 ? (
                      <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-md dark:border-neutral-700 dark:bg-neutral-900">
                        <SearchResults
                          query={hostSearch}
                          isPending={hostVariantSearch.isPending}
                          isFetching={hostVariantSearch.isFetching}
                          isFetched={hostVariantSearch.isFetched}
                          itemCount={hostHits.length}
                          isError={hostVariantSearch.isError}
                          onRetry={() => void hostVariantSearch.refetch()}
                          rowKind="product"
                          listProps={{ className: 'max-h-56 overflow-auto' }}
                        >
                          {hostHits.map((h) => (
                            <li key={h.id}>
                              <button
                                type="button"
                                className="flex w-full px-3 py-2 text-left text-button hover:bg-neutral-50 dark:hover:bg-white/[0.04]"
                                onClick={() => {
                                  setHostVariant(h)
                                  setHostSearch('')
                                }}
                              >
                                {displayProductTitle(h.product.title, h.title)}
                              </button>
                            </li>
                          ))}
                        </SearchResults>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            ) : null}

            {mode === 'manual' || (mode === 'edit' && editing && !editing.hasChannelMapping) ? (
              <>
                <div>
                  <ModalFieldLabel htmlFor="pack-title">{t('packs.field.title')}</ModalFieldLabel>
                  <input
                    id="pack-title"
                    autoFocus={mode === 'manual'}
                    className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <ModalFieldLabel>{t('packs.field.brand')}</ModalFieldLabel>
                  <Select value={boutiqueId || undefined} onValueChange={setBoutiqueId}>
                    <SelectTrigger className="h-9 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {boutiques.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <ModalFieldLabel htmlFor="pack-sku">{t('packs.field.sku')}</ModalFieldLabel>
                    <input
                      id="pack-sku"
                      className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                    />
                  </div>
                  <div>
                    <ModalFieldLabel htmlFor="pack-barcode">{t('packs.field.barcode')}</ModalFieldLabel>
                    <input
                      id="pack-barcode"
                      className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <ModalFieldLabel htmlFor="pack-price">{t('packs.field.price')}</ModalFieldLabel>
                    <input
                      id="pack-price"
                      type="number"
                      step="0.001"
                      min={0}
                      placeholder="—"
                      className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                  <div>
                    <ModalFieldLabel htmlFor="pack-compare">{t('packs.field.compareAt')}</ModalFieldLabel>
                    <input
                      id="pack-compare"
                      type="number"
                      step="0.001"
                      className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                      value={compareAt}
                      onChange={(e) => setCompareAt(e.target.value)}
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-label">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  {t('packs.active')}
                </label>
              </>
            ) : null}

            {mode === 'define' && !editing && defineStep === 2 && hostVariant ? (
              <div className="rounded-lg border border-neutral-200 px-3 py-2 text-body-sm dark:border-neutral-800">
                <span className="font-medium text-neutral-900 dark:text-neutral-100">
                  {displayProductTitle(hostVariant.product.title, hostVariant.title)}
                </span>
                {hostVariant.sku ? (
                  <span className="ms-2 text-neutral-500">
                    {t('packs.field.sku')} {hostVariant.sku}
                  </span>
                ) : null}
              </div>
            ) : null}

            {mode === 'edit' && editing?.hasChannelMapping ? (
              <div className="rounded-lg border border-neutral-200 px-3 py-2 text-body-sm dark:border-neutral-800">
                <span className="font-medium">{editing.title}</span>
                {editing.syncedFromShopify ? (
                  <span className="ms-2 text-neutral-500">{t('packs.syncedFromShopify')}</span>
                ) : null}
              </div>
            ) : null}

            {(mode === 'manual' ||
              mode === 'edit' ||
              (mode === 'define' && defineStep === 2)) &&
              renderComponentRows()}
          </ModalBody>
          <ModalFooter
            cancelLabel={
              mode === 'define' && !editing && defineStep === 2 && !lockHost
                ? t('packs.defineBack')
                : t('packs.cancel')
            }
            onCancel={() => {
              if (mode === 'define' && !editing && defineStep === 2 && !lockHost) {
                setDefineStep(1)
                return
              }
              onOpenChange(false)
            }}
            confirmLabel={
              mode === 'define' && !editing && defineStep === 1
                ? t('packs.defineContinue')
                : mode === 'define' && !editing
                  ? t('packs.defineSave')
                  : t('packs.save')
            }
            confirmDisabled={
              busy ||
              (mode === 'define' && !editing && defineStep === 1 && !hostVariant) ||
              (mode === 'manual' && !title.trim())
            }
            confirmLoading={busy}
            onConfirm={() => {
              if (mode === 'define' && !editing && defineStep === 1) {
                if (!hostVariant) {
                  setError(t('packs.needVariant'))
                  return
                }
                setDefineStep(2)
                setError(null)
                return
              }
              void onSave()
            }}
          />
        </ModalContent>
      </Modal>
      <Modal open={applyPrompt != null} onOpenChange={(next) => !next && setApplyPrompt(null)}>
        <ModalContent>
          <ModalHeader title={t('packs.applyOpenTitle')} />
          <ModalBody>
            <p className="text-body-sm">{t('packs.applyOpenBody', { count: applyPrompt ?? 0 })}</p>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('packs.applyOpenNo')}
            confirmLabel={t('packs.applyOpenYes')}
            onCancel={() => {
              setApplyPrompt(null)
              void onSave(false)
            }}
            onConfirm={() => {
              setApplyPrompt(null)
              void onSave(true)
            }}
          />
        </ModalContent>
      </Modal>
    </>
  )
}
