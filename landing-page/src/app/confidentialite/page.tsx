import type { Metadata } from 'next'

import { PrivacyPolicyContent } from '@/components/legal/privacy-policy-content'
import { LegalPageShell } from '@/components/legal/legal-page-shell'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { SITE_ROUTES } from '@/lib/site-routes'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Politique de confidentialité'
const description = `Politique de confidentialité de ${LEGAL.appName} — traitement des données, intégrations Shopify et Meta Ads, conformité RGPD.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: SITE_ROUTES.privacy,
})

export default function PrivacyPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, SITE_ROUTES.privacy)} />
      <LegalPageShell page="privacy">
        <PrivacyPolicyContent />
      </LegalPageShell>
    </>
  )
}
