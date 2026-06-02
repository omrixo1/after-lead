import type { MetadataRoute } from 'next'

import { LEGAL } from '@/lib/legal'
import { SITE_ROUTES } from '@/lib/site-routes'

const LAST_MODIFIED = LEGAL.lastUpdatedIso
const SITE = 'https://afterlead.io'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${SITE}${SITE_ROUTES.pricing}`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${SITE}${SITE_ROUTES.apiDocumentation}`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.75,
    },
    {
      url: `${SITE}${SITE_ROUTES.terms}`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${SITE}${SITE_ROUTES.privacy}`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${SITE}${SITE_ROUTES.dataDeletion}`,
      lastModified: LAST_MODIFIED,
      changeFrequency: 'yearly',
      priority: 0.2,
    },
  ]
}
