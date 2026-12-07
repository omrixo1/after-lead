import { Link } from 'react-router-dom'
import { buttonVariants } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

/** Raccourci vers le catalogue ERP (gestion produits hors caisse). */
export function PosProductsPage() {
  const { t } = useI18n()
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-heading-lg">{t('pos.products.title')}</h1>
      <Link
        to="/app/products"
        className={buttonVariants({ variant: 'primary', size: 'lg' })}
      >
        {t('pos.products.openCatalog')}
      </Link>
    </div>
  )
}
