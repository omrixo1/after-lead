import type { Metadata, Viewport } from 'next'
import Script from 'next/script'

import { JsonLd } from '@/components/landing/json-ld'
import { ThemeShell } from '@/components/landing/theme-toggle'
import { APP_ORIGIN_FOR_PRECONNECT } from '@/lib/app-url'
import { preferencesInitScript } from '@/lib/preferences'
import { organizationJsonLd, rootMetadata } from '@/lib/seo'

import './globals.css'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#050505' },
  ],
}

export const metadata: Metadata = rootMetadata

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/TWKEverett-Regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/TWKEverett-Bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href={APP_ORIGIN_FOR_PRECONNECT} />
        <link rel="dns-prefetch" href={APP_ORIGIN_FOR_PRECONNECT} />
      </head>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <JsonLd data={organizationJsonLd()} />
        <Script id="prefs-init" strategy="beforeInteractive">
          {preferencesInitScript}
        </Script>
        <ThemeShell>{children}</ThemeShell>
      </body>
    </html>
  )
}
