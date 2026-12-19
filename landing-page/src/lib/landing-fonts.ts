import localFont from 'next/font/local'

/**
 * Self-hosted Arabic faces (no Google Fonts fetch at build time).
 * Arabic glyphs: next/font/local (preloaded). Latin / latin-ext: companion CSS
 * `arabic-fonts-latin.css` under the plain family names used as stack fallbacks.
 */
export const fontArabicSans = localFont({
  src: [
    {
      path: '../fonts/alexandria/alexandria-arabic-400-normal.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../fonts/alexandria/alexandria-arabic-500-normal.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: '../fonts/alexandria/alexandria-arabic-600-normal.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../fonts/alexandria/alexandria-arabic-700-normal.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-arabic-sans',
  display: 'swap',
})

export const fontArabicDisplay = localFont({
  src: [
    {
      path: '../fonts/changa/changa-arabic-500-normal.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: '../fonts/changa/changa-arabic-600-normal.woff2',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../fonts/changa/changa-arabic-700-normal.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-arabic-display',
  display: 'swap',
})
