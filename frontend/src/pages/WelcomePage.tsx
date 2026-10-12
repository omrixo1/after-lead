import { useI18n } from '@/lib/i18n'

export function WelcomePage() {
  const { t } = useI18n()
  return (
    <section className="mx-auto max-w-lg px-6 py-16">
      <p className="text-sm text-muted-foreground">{t('welcome.body')}</p>
    </section>
  )
}
