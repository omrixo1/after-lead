import { Link } from 'react-router-dom'

import { buttonVariants } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function NotFoundPage() {
  const { t } = useI18n()
  return (
    <div className="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-medium tracking-tight text-foreground">{t('notFound.title')}</h1>
      <p className="max-w-sm text-page-title text-muted-foreground">{t('notFound.body')}</p>
      <Link to="/app" className={cn(buttonVariants({ variant: 'primary' }))}>
        {t('notFound.back')}
      </Link>
    </div>
  )
}