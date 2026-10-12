import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Eye, EyeOff, Loader2, Plug } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  connectApp,
  fetchShopifySetupMeta,
  registerShopifyApp,
  type ShopifySetupMeta,
} from '@/lib/apps-api'
import { isValidMyshopifyDomain, normalizeShopifyShop, shopifyShopPrefix } from '@/lib/shopify-shop'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Mode = 'oauth' | 'webhook_secret'

type Props = {
  token: string
  tenantId: string
  onConnected: () => void
  onError: (message: string) => void
}

export function ShopifyConnectPanel({ token, tenantId, onConnected, onError }: Props) {
  const { t } = useI18n()
  const [meta, setMeta] = useState<ShopifySetupMeta | null>(null)
  const [mode, setMode] = useState<Mode>('oauth')
  const [shop, setShop] = useState('')
  const [name, setName] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [signingKey, setSigningKey] = useState('')
  const [showClientSecret, setShowClientSecret] = useState(false)
  const [showSigningKey, setShowSigningKey] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [installUrl, setInstallUrl] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    fetchShopifySetupMeta(token)
      .then((row) => {
        setMeta(row)
        if (!row.allowWebhookSecretMode && mode === 'webhook_secret') setMode('oauth')
      })
      .catch((err: Error) => onError(err.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const normalizedShop = normalizeShopifyShop(shop)
  const shopValid = isValidMyshopifyDomain(normalizedShop)
  const shopError = touched.shop && shop.trim() && !shopValid ? t('apps.shopInvalid') : null

  const oauthValid = shopValid && clientId.trim().length > 0 && clientSecret.trim().length > 0
  const webhookValid = shopValid && signingKey.trim().length > 0
  const canSubmit = Boolean(tenantId) && (mode === 'oauth' ? oauthValid : webhookValid) && !busy

  const defaultName = shopValid ? shopifyShopPrefix(normalizedShop) : ''

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1400)
    } catch {
      onError('Clipboard unavailable')
    }
  }

  async function onSubmit() {
    if (!canSubmit) return
    setBusy(true)
    onError('')
    try {
      const displayName = name.trim() || defaultName
      if (mode === 'oauth') {
        const registered = await registerShopifyApp(token, {
          tenantId,
          shop: normalizedShop,
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim(),
          name: displayName || undefined,
          frontendPath: '/integrations/shopify',
        })
        setInstallUrl(registered.installUrl ?? null)
        setClientSecret('')
      } else {
        await connectApp(token, 'shopify', {
          tenantId,
          name: displayName || undefined,
          externalAccountId: normalizedShop,
          credentials: {
            mode: 'webhook_secret',
            webhookSecret: signingKey.trim(),
            shop: normalizedShop,
          },
        })
        setInstallUrl(null)
        setSigningKey('')
      }
      onConnected()
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const modes = useMemo(() => {
    const list: Array<{ id: Mode; label: string }> = [{ id: 'oauth', label: t('apps.mode.custom') }]
    if (meta?.allowWebhookSecretMode !== false) {
      list.push({ id: 'webhook_secret', label: t('apps.mode.webhook') })
    }
    return list
  }, [meta?.allowWebhookSecretMode, t])

  return (
    <div className="space-y-4">
      {modes.length > 1 ? (
        <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
          {modes.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id)
                setInstallUrl(null)
              }}
              className={cn(
                'flex-1 rounded-md px-2 py-1.5 text-[12px] font-medium leading-4 transition',
                mode === item.id
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-[#242424] dark:text-neutral-100'
                  : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {mode === 'oauth' && meta ? (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-3 dark:border-neutral-700 dark:bg-neutral-900/50">
          <p className="mb-2 text-[12px] font-semibold text-neutral-700 dark:text-neutral-200">{t('apps.devDashboard')}</p>
          <div className="space-y-2">
            <CopyRow label={t('apps.appUrl')} value={meta.appUrl} copied={copiedKey === 'app'} onCopy={() => void copyText('app', meta.appUrl)} copyLabel={t('apps.copy')} copiedLabel={t('apps.copied')} />
            <CopyRow label={t('apps.redirectUrl')} value={meta.redirectUrl} copied={copiedKey === 'redirect'} onCopy={() => void copyText('redirect', meta.redirectUrl)} copyLabel={t('apps.copy')} copiedLabel={t('apps.copied')} />
            <CopyRow label={t('apps.scopes')} value={meta.scopes} copied={copiedKey === 'scopes'} onCopy={() => void copyText('scopes', meta.scopes)} copyLabel={t('apps.copy')} copiedLabel={t('apps.copied')} />
          </div>
        </div>
      ) : null}

      {mode === 'webhook_secret' ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t('apps.devModeBadge')}
        </div>
      ) : null}

      <FormField
        label={t('apps.shopDomain')}
        helper={t('apps.shopHelper')}
        error={shopError}
      >
        <input
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          onBlur={() => {
            setTouched((cur) => ({ ...cur, shop: true }))
            setShop(normalizeShopifyShop(shop))
          }}
          className={inputClass(Boolean(shopError))}
          placeholder="ma-boutique.myshopify.com"
          autoComplete="off"
        />
      </FormField>

      <FormField label={t('apps.col.name')} helper={t('apps.nameHelper')}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass(false)}
          placeholder={defaultName || undefined}
          autoComplete="off"
        />
      </FormField>

      {mode === 'oauth' ? (
        <>
          <FormField label="Client ID" helper={t('apps.clientIdHelper')}>
            <input
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className={inputClass(false)}
              autoComplete="off"
            />
          </FormField>
          <FormField label="Client secret" helper={t('apps.clientSecretHelper')}>
            <SecretInput
              value={clientSecret}
              onChange={setClientSecret}
              show={showClientSecret}
              onToggle={() => setShowClientSecret((v) => !v)}
              showLabel={t('apps.showSecret')}
              hideLabel={t('apps.hideSecret')}
              placeholder={t('apps.secretStored')}
            />
          </FormField>
        </>
      ) : (
        <>
          <FormField label={t('apps.signingKey')} helper={t('apps.signingKeyHelper')}>
            <SecretInput
              value={signingKey}
              onChange={setSigningKey}
              show={showSigningKey}
              onToggle={() => setShowSigningKey((v) => !v)}
              showLabel={t('apps.showSecret')}
              hideLabel={t('apps.hideSecret')}
              placeholder={t('apps.secretStored')}
            />
          </FormField>
          {meta ? (
            <div className="space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-neutral-700">
              <p className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">{t('apps.webhookUrlLabel')}</p>
              <CopyRow
                label=""
                value={meta.webhookUrl}
                copied={copiedKey === 'webhook'}
                onCopy={() => void copyText('webhook', meta.webhookUrl)}
                copyLabel={t('apps.copy')}
                copiedLabel={t('apps.copied')}
              />
              <p className="pt-1 text-[12px] font-medium text-neutral-600 dark:text-neutral-300">{t('apps.webhookEvents')}</p>
              <ul className="list-inside list-disc text-[12px] text-neutral-500">
                <li>{t('apps.webhookEvent.create')}</li>
                <li>{t('apps.webhookEvent.update')}</li>
                <li>{t('apps.webhookEvent.cancel')}</li>
              </ul>
            </div>
          ) : null}
        </>
      )}

      <Button type="button" className="w-full" disabled={!canSubmit} onClick={() => void onSubmit()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Plug className="size-4" />}
        {mode === 'oauth' ? t('apps.saveGenerateLink') : t('apps.connect')}
      </Button>

      {installUrl ? (
        <div className="space-y-2 rounded-xl border border-green-200 bg-green-50/60 p-3 dark:border-green-900 dark:bg-green-950/30">
          <p className="text-[12px] font-semibold text-green-800 dark:text-green-200">{t('apps.sendLinkToMerchant')}</p>
          <CopyRow
            label={t('apps.installLink')}
            value={installUrl}
            copied={copiedKey === 'install'}
            onCopy={() => void copyText('install', installUrl)}
            copyLabel={t('apps.copy')}
            copiedLabel={t('apps.copied')}
          />
        </div>
      ) : null}
    </div>
  )
}

function FormField({
  label,
  helper,
  error,
  children,
}: {
  label: string
  helper?: string
  error?: string | null
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium leading-4 text-neutral-700 dark:text-neutral-200">{label}</span>
      {children}
      {error ? (
        <span className="text-[12px] text-red-600">{error}</span>
      ) : helper ? (
        <span className="text-[12px] text-neutral-500">{helper}</span>
      ) : null}
    </label>
  )
}

function SecretInput({
  value,
  onChange,
  show,
  onToggle,
  showLabel,
  hideLabel,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  show: boolean
  onToggle: () => void
  showLabel: string
  hideLabel: string
  placeholder: string
}) {
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass(false), 'pe-10')}
        autoComplete="new-password"
        placeholder={placeholder}
      />
      <button
        type="button"
        aria-label={show ? hideLabel : showLabel}
        onClick={onToggle}
        className="absolute end-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
  copyLabel,
  copiedLabel,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: () => void
  copyLabel: string
  copiedLabel: string
}) {
  return (
    <div className="min-w-0">
      {label ? <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</p> : null}
      <div className="flex items-center gap-1.5">
        <code className="min-w-0 flex-1 truncate rounded-md border border-neutral-200 bg-white px-2 py-1.5 text-[11px] text-neutral-700 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300">
          {value}
        </code>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 text-[11px] font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
        >
          {copied ? <Check className="size-3.5 text-green-600" /> : <Copy className="size-3.5" />}
          {copied ? copiedLabel : copyLabel}
        </button>
      </div>
    </div>
  )
}

function inputClass(invalid: boolean) {
  return cn(
    'h-9 w-full rounded-lg border bg-white px-2.5 text-[13px] text-neutral-900 outline-none placeholder:text-neutral-400 dark:bg-neutral-900 dark:text-neutral-100',
    invalid
      ? 'border-red-400 focus:border-red-500'
      : 'border-neutral-200 focus:border-neutral-400 dark:border-neutral-700 dark:focus:border-neutral-500',
  )
}
