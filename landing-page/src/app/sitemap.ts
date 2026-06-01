import type { MetadataRoute } from 'next'

import { LEGAL } from '@/lib/legal'

const LAST_MODIFIED = LEGAL.lastUpdatedIso

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://afterlead.io',
      lastModified: LAST_MODIFIED,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: 'https://afterlead.io/pricing',
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: 'https://afterlead.io/terms',
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: 'https://afterlead.io/privacy',
      lastModified: LAST_MODIFIED,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: 'https://afterlead.io/data-deletion',
      lastModified: LAST_MODIFIED,
      changeFrequency: 'yearly',
      priority: 0.2,
    },
  ]
}
