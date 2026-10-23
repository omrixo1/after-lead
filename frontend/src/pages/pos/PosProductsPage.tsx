import { Link } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'

/** Raccourci vers le catalogue ERP (gestion produits hors caisse). */
export function PosProductsPage() {
  const { t } = useI18n()
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-[18px] font-semibold">{t('pos.products.title')}</h1>
      <p className="text-[14px] text-neutral-600 dark:text-neutral-300">{t('pos.products.desc')}</p>
      <Link
        to="/app/products"
        className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground"
      >
        {t('pos.products.openCatalog')}
      </Link>
    </div>
  )
}
