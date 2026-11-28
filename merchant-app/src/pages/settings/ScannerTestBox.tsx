import { useState } from 'react'

import { inspectScanInput, type ScanInputInfo } from '@afterlead/shared'

import { useI18n } from '@/lib/i18n'
import { sx } from '@/pages/settings/settings-ui'

/** « Tester mon scanner »: shows what the scanner typed and what the application understands from it. */
export function ScannerTestBox() {
  const { t } = useI18n()
  const [report, setReport] = useState<ScanInputInfo | null>(null)
  const [value, setValue] = useState('')

  return (
    <div className="space-y-3">
      <input
        className={sx.control}
        value={value}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={t('shippingUi.settings.scanTest.placeholder')}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (value) setReport(inspectScanInput(value))
          setValue('')
        }}
      />
      <div
        role="status"
        className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950/60"
      >
        {report ? (
          <dl className="space-y-1.5">
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-neutral-500">{t('shippingUi.settings.scanTest.raw')}</dt>
              <dd className="font-mono font-semibold" dir="ltr">
                {visible(report.raw)}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="text-neutral-500">{t('shippingUi.settings.scanTest.code')}</dt>
              <dd className="font-mono font-semibold" dir="ltr">
                {report.code || '—'}
              </dd>
            </div>
            {report.azertyFixed ? <p className="text-amber-700 dark:text-amber-300">{t('shippingUi.settings.scanTest.fixed')}</p> : null}
            {report.stripped ? <p className="text-amber-700 dark:text-amber-300">{t('shippingUi.settings.scanTest.stripped')}</p> : null}
            {report.code ? <p className="text-emerald-700 dark:text-emerald-300">{t('shippingUi.settings.scanTest.ok')}</p> : null}
            <button type="button" className="text-primary hover:underline" onClick={() => setReport(null)}>
              {t('shippingUi.settings.scanTest.clear')}
            </button>
          </dl>
        ) : (
          <p className="text-neutral-500">{t('shippingUi.settings.scanTest.empty')}</p>
        )}
      </div>
    </div>
  )
}

/** Control characters made visible, so that a hidden prefix/suffix of the scanner shows. */
function visible(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, (c) => `⟨${c.charCodeAt(0).toString(16).padStart(2, '0')}⟩`)
}
