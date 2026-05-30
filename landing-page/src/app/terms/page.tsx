import type { Metadata } from 'next'

import { TermsOfServiceContent } from '@/components/legal/terms-of-service-content'
import { LegalPageLayout } from '@/components/landing/LegalPageLayout'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = "Conditions générales d'utilisation"
const description = `Conditions générales d'utilisation de la plateforme ${LEGAL.appName} — ERP e-commerce COD, intégrations Shopify et Meta Ads, conformité RGPD.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/terms',
})

export default function TermsPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, '/terms')} />
      <LegalPageLayout title="Conditions générales d'utilisation" lastUpdated={LEGAL.lastUpdated}>
        <TermsOfServiceContent />
      </LegalPageLayout>
    </>
  )
}
