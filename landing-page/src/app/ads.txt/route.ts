import { NextResponse } from 'next/server'

/** Ligne IAB ads.txt pour Google AdSense / Ad Manager (variable d’env au déploiement). */
function buildAdsTxt(): string {
  const raw = process.env.GOOGLE_ADS_PUBLISHER_ID?.trim()
  if (!raw) {
    return '# ads.txt — définir GOOGLE_ADS_PUBLISHER_ID (ex. pub-1234567890123456)\n'
  }

  const pubId = raw.startsWith('pub-') ? raw : `pub-${raw}`
  return `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`
}

export function GET() {
  return new NextResponse(buildAdsTxt(), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
