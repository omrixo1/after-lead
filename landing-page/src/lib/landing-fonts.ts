import { Alexandria, Changa } from 'next/font/google'

/** Corps de texte arabe — géométrique, lisible, moderne. */
export const fontArabicSans = Alexandria({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic-sans',
  display: 'swap',
})

/** Titres arabe — plus expressif, bon contraste avec Alexandria. */
export const fontArabicDisplay = Changa({
  subsets: ['arabic'],
  weight: ['500', '600', '700'],
  variable: '--font-arabic-display',
  display: 'swap',
})
