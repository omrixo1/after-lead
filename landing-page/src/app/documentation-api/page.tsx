import type { Metadata } from 'next'

import { ApiDocsPageContent } from '@/components/landing/ApiDocsPage'
import { JsonLd } from '@/components/landing/json-ld'
import { SITE_ROUTES } from '@/lib/site-routes'
import { pageMetadata, webPageJsonLd } from '@/lib/seo'

const title = 'Documentation API'
const description =
  'API Connect AfterLead — intégrez votre boutique custom : commandes, catalogue, authentification HMAC sécurisée.'

export const metadata: Metadata = pageMetadata({
  title,
  description,
  path: SITE_ROUTES.apiDocumentation,
})

export default function ApiDocsPage() {
  return (
    <>
      <JsonLd data={webPageJsonLd(title, description, SITE_ROUTES.apiDocumentation)} />
      <ApiDocsPageContent />
    </>
  )
}
