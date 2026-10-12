import { Package } from 'lucide-react'

import { useI18n } from '@/lib/i18n'

export function ProductsPage() {
  const { t } = useI18n()
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:p-6">
      <h1 className="text-xl font-semibold tracking-tight text-foreground">{t('nav.products')}</h1>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border text-muted-foreground">
        <Package className="size-8 opacity-50" />
        <p className="text-sm">{t('products.empty')}</p>
      </div>
    </div>
  )
}
