import { Loader2, Minus, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { usePublicStorefront } from '@/context/PublicStorefrontContext'
import { StoreText } from '@/components/StoreText'
import { buildSectionShell } from '@/lib/appearance-style'
import {
  createCheckoutIdempotencyKey,
  submitPublicCheckout,
  type PublicCheckoutConfirmation,
} from '@/lib/public-checkout'
import { PublicStorefrontApiError } from '@/lib/public-storefront-api'
import { isValidTunisianPhone } from '@/lib/tunisian-phone'
import { str } from '@/lib/props'
import {
  codFormFieldById,
  parseCodFormFields,
  type CodFormFieldDef,
  type CodFormFieldId,
} from '@/orders/formFields'
import { formatPrice } from '@/products/formatPrice'
import { hydratePublicProductQuery } from '@/products/publicProductSource'
import { parseProductQuery } from '@/products/parseProductQuery'
import type { Product } from '@/products/types'
import type { SectionComponentProps } from '@/types'

const inputClass = 'h-9 w-full rounded-lg border px-3 text-sm'
const textareaClass = 'min-h-[80px] w-full rounded-lg border px-3 py-2 text-sm'

type FormValues = Partial<Record<CodFormFieldId, string>>

function FormFieldInput({
  field,
  value,
  onChange,
  disabled,
}: {
  field: CodFormFieldDef
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const style = { borderColor: 'var(--store-border)' }

  if (field.inputType === 'textarea') {
    return (
      <textarea
        className={textareaClass}
        style={style}
        placeholder={field.placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      />
    )
  }

  if (field.inputType === 'select') {
    return (
      <select
        className={inputClass}
        style={style}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        <option value="">{field.placeholder}</option>
        {(field.options ?? []).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    )
  }

  return (
    <input
      className={inputClass}
      style={style}
      type={field.inputType}
      placeholder={field.placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      autoComplete={field.id === 'phone' ? 'tel' : field.id === 'email' ? 'email' : 'on'}
    />
  )
}

function buildCustomerPayload(
  values: FormValues,
  enabledFields: CodFormFieldId[],
): {
  name: string
  phone: string
  email?: string
  address: string
  city: string
  zip?: string
  notes?: string
} {
  const get = (id: CodFormFieldId) => values[id]?.trim() ?? ''
  const used = new Set(enabledFields)

  let notes = used.has('notes') ? get('notes') : ''
  const governorate = used.has('governorate') ? get('governorate') : ''
  const whatsapp = used.has('whatsapp') ? get('whatsapp') : ''

  if (governorate) {
    notes = notes ? `${notes}\nGouvernorat : ${governorate}` : `Gouvernorat : ${governorate}`
  }
  if (whatsapp) {
    notes = notes ? `${notes}\nWhatsApp : ${whatsapp}` : `WhatsApp : ${whatsapp}`
  }

  const city = get('city') || governorate

  return {
    name: get('fullName'),
    phone: get('phone'),
    email: used.has('email') && get('email') ? get('email') : undefined,
    address: get('address'),
    city,
    zip: used.has('postalCode') && get('postalCode') ? get('postalCode') : undefined,
    notes: notes || undefined,
  }
}

function validateForm(
  values: FormValues,
  enabledFields: CodFormFieldId[],
  product: Product | null,
  qty: number,
): string | null {
  const needs = (id: CodFormFieldId) => enabledFields.includes(id)
  const get = (id: CodFormFieldId) => values[id]?.trim() ?? ''

  if (needs('fullName') && get('fullName').length < 2) {
    return 'Le nom complet est requis (2 caractères minimum).'
  }
  if (needs('phone')) {
    if (!get('phone')) return 'Le téléphone est requis.'
    if (!isValidTunisianPhone(get('phone'))) {
      return 'Numéro de téléphone tunisien invalide (8 chiffres, ex. 20 123 456).'
    }
  }
  if (needs('address') && get('address').length < 3) {
    return 'L’adresse de livraison est requise.'
  }
  if (
    (needs('city') || needs('governorate')) &&
    get('city').length < 2 &&
    get('governorate').length < 2
  ) {
    return 'La ville est requise.'
  }
  if (!product) return 'Aucun produit configuré pour ce formulaire.'
  if (!Number.isInteger(qty) || qty < 1 || qty > 999) {
    return 'Quantité invalide (1 à 999).'
  }
  if (!product.inStock) return 'Ce produit est en rupture de stock.'
  return null
}

export function CodOrderFormSection({ props, theme }: SectionComponentProps) {
  const title = str(props.title, 'Commander en paiement à la livraison')
  const subtitle = str(props.subtitle)
  const cta = str(props.cta, 'Confirmer ma commande')
  const note = str(props.note, 'Vous payez le livreur à la réception — pas de paiement en ligne.')
  const formFields = parseCodFormFields(props.formFields)
  const productQuery = parseProductQuery(props.productQuery)

  const { storefrontHost } = usePublicStorefront()

  const [values, setValues] = useState<FormValues>({})
  const [honeypot, setHoneypot] = useState('')
  const [qty, setQty] = useState(1)
  const [products, setProducts] = useState<Product[]>([])
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null)
  const [productsLoading, setProductsLoading] = useState(false)
  const [productsError, setProductsError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<PublicCheckoutConfirmation | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState(createCheckoutIdempotencyKey)

  const shell = buildSectionShell(props, theme)

  const visibleFields = useMemo(
    () => formFields.filter((id) => id !== 'product'),
    [formFields],
  )

  useEffect(() => {
    if (!storefrontHost) {
      setProducts([])
      setSelectedProductId(null)
      setProductsError(null)
      return
    }

    let cancelled = false
    setProductsLoading(true)
    setProductsError(null)

    void hydratePublicProductQuery(storefrontHost, productQuery)
      .then((rows) => {
        if (cancelled) return
        setProducts(rows)
        setSelectedProductId((prev) => {
          if (prev && rows.some((p) => p.id === prev)) return prev
          return rows[0]?.id ?? null
        })
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setProducts([])
        setSelectedProductId(null)
        setProductsError(
          e instanceof PublicStorefrontApiError
            ? e.message
            : e instanceof Error
              ? e.message
              : 'Impossible de charger les produits.',
        )
      })
      .finally(() => {
        if (!cancelled) setProductsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [
    storefrontHost,
    productQuery.source,
    productQuery.collectionId,
    productQuery.limit,
    productQuery.productIds?.join(','),
  ])

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  )

  const patchValue = (id: CodFormFieldId, value: string) => {
    setValues((prev) => ({ ...prev, [id]: value }))
    setSubmitError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError(null)

    if (!storefrontHost) {
      setSubmitError(
        'Commande indisponible dans cet aperçu — ouvrez la vitrine publiée (sous-domaine) ou ajoutez ?subdomain=votre-boutique à l’URL.',
      )
      return
    }

    if (honeypot.trim()) return

    const validationError = validateForm(values, formFields, selectedProduct, qty)
    if (validationError) {
      setSubmitError(validationError)
      return
    }

    const customer = buildCustomerPayload(values, formFields)
    if (customer.name.length < 2 || customer.address.length < 3 || customer.city.length < 2) {
      setSubmitError('Vérifiez les champs obligatoires.')
      return
    }
    if (!isValidTunisianPhone(customer.phone)) {
      setSubmitError('Numéro de téléphone tunisien invalide.')
      return
    }

    setSubmitting(true)
    try {
      const result = await submitPublicCheckout(storefrontHost, {
        customer,
        items: [{ storefrontProductId: selectedProduct!.id, qty }],
        notes: customer.notes,
        _honeypot: '',
        idempotencyKey,
      })
      setConfirmation(result)
      setValues({})
      setQty(1)
      setIdempotencyKey(createCheckoutIdempotencyKey())
    } catch (err) {
      if (err instanceof PublicStorefrontApiError) {
        setSubmitError(err.message)
      } else if (err instanceof Error) {
        setSubmitError(err.message)
      } else {
        setSubmitError('Impossible d’enregistrer la commande.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmation) {
    return (
      <section
        id={shell.id}
        className="store-section"
        style={{
          ...shell.style,
          backgroundColor: 'var(--store-surface)',
        }}
      >
        <div className={`${shell.contentClassName} max-w-lg text-center`}>
          <div
            className="space-y-3 rounded-xl p-6 ring-1"
            style={{
              borderRadius: 'var(--store-radius)',
              backgroundColor: 'var(--store-background)',
              borderColor: 'var(--store-border)',
            }}
          >
            <p className="store-heading text-xl font-bold text-emerald-700 dark:text-emerald-400">
              Commande enregistrée
            </p>
            <p className="text-sm">{confirmation.message}</p>
            <p className="font-mono text-lg font-semibold">{confirmation.orderReference}</p>
            <p className="store-muted text-sm">
              Total : {formatPrice(confirmation.total)} — nous vous contacterons pour confirmer.
            </p>
            <button
              type="button"
              className="store-btn store-btn-outline mt-2"
              onClick={() => setConfirmation(null)}
            >
              Nouvelle commande
            </button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section
      id={shell.id}
      className="store-section"
      style={{
        ...shell.style,
        backgroundColor: 'var(--store-surface)',
      }}
    >
      <div className={`${shell.contentClassName} max-w-lg`}>
        <div className="mb-6 text-center">
          <StoreText
            fieldKey="title"
            props={props}
            theme={theme}
            as="h2"
            className="store-heading text-2xl font-bold"
          >
            {title}
          </StoreText>
          {subtitle ? (
            <StoreText
              fieldKey="subtitle"
              props={props}
              theme={theme}
              as="p"
              className="store-muted mt-2"
            >
              {subtitle}
            </StoreText>
          ) : null}
        </div>
        <form
          className="relative space-y-4 p-6 ring-1"
          style={{
            borderRadius: 'var(--store-radius)',
            backgroundColor: 'var(--store-background)',
            borderColor: 'var(--store-border)',
          }}
          onSubmit={(e) => void handleSubmit(e)}
        >
          <input
            type="text"
            name="_honeypot"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
          />

          {productsLoading ? (
            <p className="store-muted flex items-center justify-center gap-2 py-4 text-sm">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Chargement du produit…
            </p>
          ) : productsError ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {productsError}
            </p>
          ) : products.length === 0 ? (
            <p className="store-muted rounded-lg border border-dashed px-3 py-4 text-center text-sm">
              {storefrontHost
                ? 'Aucun produit publié pour ce formulaire — configurez la source produit dans le builder.'
                : 'Produits visibles une fois la vitrine publiée (sous-domaine requis).'}
            </p>
          ) : (
            <div
              className="space-y-3 rounded-lg border p-3"
              style={{ borderColor: 'var(--store-border)' }}
            >
              {products.length > 1 ? (
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Produit</span>
                  <select
                    className={inputClass}
                    style={{ borderColor: 'var(--store-border)' }}
                    value={selectedProductId ?? ''}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    disabled={submitting}
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} — {formatPrice(p.price)}
                        {!p.inStock ? ' (rupture)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : selectedProduct ? (
                <div>
                  <p className="text-sm font-medium">{selectedProduct.title}</p>
                  <p className="store-muted text-sm">{formatPrice(selectedProduct.price)}</p>
                  {!selectedProduct.inStock ? (
                    <p className="mt-1 text-xs text-destructive">Rupture de stock</p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <StoreText
                  fieldKey="formLabel"
                  props={props}
                  theme={theme}
                  as="span"
                  className="text-sm font-medium"
                >
                  Quantité
                </StoreText>
                <div
                  className="flex items-center rounded-lg border"
                  style={{ borderColor: 'var(--store-border)' }}
                >
                  <button
                    type="button"
                    className="flex size-9 items-center justify-center disabled:opacity-40"
                    disabled={submitting || qty <= 1}
                    aria-label="Diminuer"
                    onClick={() => setQty((n) => Math.max(1, n - 1))}
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="min-w-[2rem] text-center text-sm font-medium">{qty}</span>
                  <button
                    type="button"
                    className="flex size-9 items-center justify-center disabled:opacity-40"
                    disabled={submitting || qty >= 999}
                    aria-label="Augmenter"
                    onClick={() => setQty((n) => Math.min(999, n + 1))}
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {visibleFields.map((id) => {
            const field = codFormFieldById(id)
            return (
              <div key={id} className="space-y-1">
                <label className="text-sm font-medium" htmlFor={`cod-${id}`}>
                  <StoreText fieldKey="formLabel" props={props} theme={theme}>
                    {field.label}
                  </StoreText>
                  {['fullName', 'phone', 'address'].includes(id) ? (
                    <span className="text-destructive"> *</span>
                  ) : null}
                </label>
                <FormFieldInput
                  field={field}
                  value={values[id] ?? ''}
                  onChange={(v) => patchValue(id, v)}
                  disabled={submitting}
                />
              </div>
            )
          })}

          {submitError ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {submitError}
            </p>
          ) : null}

          <StoreText
            fieldKey="note"
            props={props}
            theme={theme}
            as="p"
            className="rounded-lg px-3 py-2 text-sm"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--store-primary) 10%, transparent)',
              color: 'var(--store-text)',
            }}
          >
            {note}
          </StoreText>
          <button
            type="submit"
            className="store-btn store-btn-primary flex w-full items-center justify-center gap-2 py-2.5 disabled:opacity-60"
            disabled={submitting || productsLoading || !selectedProduct?.inStock}
          >
            {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {submitting ? (
              'Envoi…'
            ) : (
              <StoreText fieldKey="cta" props={props} theme={theme}>
                {cta}
              </StoreText>
            )}
          </button>
        </form>
      </div>
    </section>
  )
}
