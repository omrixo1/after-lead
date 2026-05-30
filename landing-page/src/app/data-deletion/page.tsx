import type { Metadata } from 'next'

import { DataDeletionContent } from '@/components/legal/data-deletion-content'
import { LegalPageLayout } from '@/components/landing/LegalPageLayout'
import { JsonLd } from '@/components/landing/json-ld'
import { LEGAL } from '@/lib/legal'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Suppression des données'
const description = `Instructions de suppression des données ${LEGAL.appName} — Meta Ads, Shopify et compte utilisateur. Conformité RGPD.`

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: '/data-deletion',
  noIndex: true,
})

export default function DataDeletionPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, '/data-deletion')} />
      <LegalPageLayout title="Suppression des données" lastUpdated={LEGAL.lastUpdated}>
        <DataDeletionContent />
      </LegalPageLayout>
    </>
  )
}
