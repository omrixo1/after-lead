import { useState } from 'react'
import { PackageCheck, Printer } from 'lucide-react'
import { Button, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { printLabelsFromClick } from '@/lib/shipping-api'

import { useOrderPrepack } from './handout-queries'
import { errText, prepackLabelKey } from './handout-utils'

/** Pack station: the order matches a pre-packed parcel → print the label, scan the parcel, done. */
export function OrderPrepackBanner({ orderId, passed }: { orderId: string; passed: boolean }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const prepack = useOrderPrepack(orderId, !passed)
  const [printing, setPrinting] = useState(false)
  if (!prepack || passed || prepack.status === 'USED') return null

  async function print() {
    if (!token) return
    setPrinting(true)
    try {
      await printLabelsFromClick(token, [orderId])
    } catch (e) {
      toast.error(errText(e, t('common.error')))
    } finally {
      setPrinting(false)
    }
  }

  return (
    <div className="mb-3 flex w-full flex-wrap items-center gap-3 rounded-xl border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-950 dark:border-violet-900/60 dark:bg-violet-950/30 dark:text-violet-100">
      <PackageCheck className="size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t(prepackLabelKey(prepack), { code: prepack.code })}</p>
        <p className="text-xs opacity-80">{prepack.name}</p>
        <p className="mt-0.5 text-xs">{t('wmsHandout.prepack.hint')}</p>
      </div>
      <Button size="sm" variant="secondary" loading={printing} onClick={() => void print()}>
        <Printer className="size-4" />
        {t('wmsHandout.prepack.printLabel')}
      </Button>
    </div>
  )
}
