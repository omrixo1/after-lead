import type { Metadata } from 'next'

import { PrivacyPolicyContent } from '@/components/legal/privacy-policy-content'
import { LegalPageLayout } from '@/components/landing/LegalPageLayout'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Politique de confidentialité'
const description = `Politique de confidentialité de ${LEGAL.appName} — traitement des données, intégrations Shopify et Meta Ads, conformité RGPD.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/privacy',
})

export default function PrivacyPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, '/privacy')} />
      <LegalPageLayout title="Politique de confidentialité" lastUpdated={LEGAL.lastUpdated}>
        <PrivacyPolicyContent />
      </LegalPageLayout>
    </>
  )
}
