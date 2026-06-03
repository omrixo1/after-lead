import type { NextConfig } from 'next'

import { LEGACY_ROUTE_REDIRECTS } from './src/lib/site-routes'

const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: {
    optimizePackageImports: ['framer-motion', 'lucide-react'],
  },
  async redirects() {
    return [
      {
        source: '/site.webmanifest',
        destination: '/manifest.webmanifest',
        permanent: true,
      },
      ...LEGACY_ROUTE_REDIRECTS.map((r) => ({
        source: r.source,
        destination: r.destination,
        permanent: true,
      })),
    ]
  },
}

export default nextConfig
