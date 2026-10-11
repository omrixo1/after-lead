import type { Metadata } from 'next'

import { PricingPageContent } from '@/components/landing/PricingPage'
import { JsonLd } from '@/components/landing/json-ld'
import { SITE_ROUTES } from '@/lib/site-routes'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Tarifs'
const description =
  'Plans After Lead pour e-commerce COD — confirmation, fulfillment, analytics Shopify & Meta. Essai gratuit, facturation mensuelle ou annuelle.'

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: SITE_ROUTES.pricing,
})

export default function PricingPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, SITE_ROUTES.pricing)} />
      <PricingPageContent />
    </>
  )
}
