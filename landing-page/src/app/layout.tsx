import type { Metadata, Viewport } from 'next'
import Script from 'next/script'

import { JsonLd } from '@/components/landing/json-ld'
import { ThemeShell } from '@/components/landing/theme-toggle'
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
    <html lang="fr" className="h-full scroll-smooth" suppressHydrationWarning>
      <body className="min-h-full bg-background font-sans text-foreground antialiased">
        <JsonLd data={organizationJsonLd()} />
        <Script id="prefs-init" strategy="beforeInteractive">
          {preferencesInitScript}
        </Script>
        <ThemeShell>{children}</ThemeShell>
      </body>
    </html>
  )
}
