import type { Metadata } from 'next'

import { TermsOfServiceContent } from '@/components/legal/terms-of-service-content'
import { LegalPageShell } from '@/components/legal/legal-page-shell'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { SITE_ROUTES } from '@/lib/site-routes'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = "Conditions générales d'utilisation"
const description = `Conditions générales d'utilisation de la plateforme ${LEGAL.appName} — ERP e-commerce COD, intégrations Shopify et Meta Ads, conformité RGPD.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: SITE_ROUTES.terms,
})

export default function TermsPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, SITE_ROUTES.terms)} />
      <LegalPageShell page="terms">
        <TermsOfServiceContent />
      </LegalPageShell>
    </>
  )
}
