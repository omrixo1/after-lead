import { useState } from 'react'
import { Check, Plug } from 'lucide-react'

import { WizardStep } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { connectApp } from '@/lib/apps-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function WooCommerceMerchantFlow({
  token,
  manageApps,
  connected,
  onChanged,
  onError,
}: {
  token: string
  manageApps: boolean
  connected: boolean
  onChanged: () => void
  onError: (message: string) => void
}) {
  const { t } = useI18n()
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    name: '',
    siteUrl: '',
    consumerKey: '',
    consumerSecret: '',
  })

  if (!manageApps) {
    return (
      <p className="text-[13px] text-neutral-600">
        {connected ? t('apps.flow.woo.connected') : t('apps.flow.woo.adminManaged')}
      </p>
    )
  }

  if (connected) {
    return <p className="text-[13px] text-green-700">{t('apps.flow.woo.connected')}</p>
  }

  async function testAndConnect() {
    setBusy(true)
    try {
      await connectApp(token, 'woocommerce', {
        name: form.name || undefined,
        externalAccountId: form.siteUrl,
        credentials: {
          consumerKey: form.consumerKey,
          consumerSecret: form.consumerSecret,
        },
      })
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2">
        {WOO_STEPS.map((label, i) => (
          <li
            key={label}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium',
              i + 1 <= step ? 'bg-teal-50 text-teal-800' : 'bg-neutral-100 text-neutral-500',
            )}
          >
            {i + 1 < step ? <Check className="size-3" /> : <span>{i + 1}</span>}
            {t(label)}
          </li>
        ))}
      </ol>

      <WizardStep stepKey={step} index={step}>
        {step === 1 ? (
          <div className="space-y-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t('apps.flow.woo.siteUrl')}</span>
              <input
                value={form.siteUrl}
                onChange={(e) => setForm((f) => ({ ...f, siteUrl: e.target.value }))}
                placeholder={t('apps.flow.woo.siteUrlPlaceholder')}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t('apps.flow.woo.name')}</span>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className={inputClass}
              />
            </label>
            <Button type="button" className="w-full" disabled={!form.siteUrl.trim()} onClick={() => setStep(2)}>
              {t('apps.flow.continue')}
            </Button>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-3 text-[13px] text-neutral-600">
            <p className="font-medium text-neutral-800">{t('apps.flow.woo.keysTitle')}</p>
            <ol className="list-decimal space-y-2 ps-5">
              <li>{t('apps.flow.woo.keysStep1')}</li>
              <li>{t('apps.flow.woo.keysStep2')}</li>
              <li>{t('apps.flow.woo.keysStep3')}</li>
            </ol>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>
                {t('apps.flow.back')}
              </Button>
              <Button type="button" className="flex-1" onClick={() => setStep(3)}>
                {t('apps.flow.woo.haveKeys')}
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t('apps.flow.woo.consumerKey')}</span>
              <input
                value={form.consumerKey}
                onChange={(e) => setForm((f) => ({ ...f, consumerKey: e.target.value }))}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium">{t('apps.flow.woo.consumerSecret')}</span>
              <input
                type="password"
                value={form.consumerSecret}
                onChange={(e) => setForm((f) => ({ ...f, consumerSecret: e.target.value }))}
                className={inputClass}
              />
            </label>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setStep(2)}>
                {t('apps.flow.back')}
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={busy || !form.consumerKey || !form.consumerSecret}
                onClick={() => void testAndConnect()}
                loading={busy}
              >
                <Plug className="size-4" />
                {t('apps.flow.woo.testConnect')}
              </Button>
            </div>
          </div>
        ) : null}
      </WizardStep>
    </div>
  )
}

const WOO_STEPS: MessageKey[] = ['apps.flow.woo.step.site', 'apps.flow.woo.step.keys', 'apps.flow.woo.step.connect']

const inputClass =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] outline-none dark:border-neutral-700 dark:bg-neutral-900'
