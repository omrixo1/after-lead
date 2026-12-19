'use client'

import { useEffect } from 'react'

import '@/fonts/arabic-fonts-latin.css'
import { fontArabicDisplay, fontArabicSans } from '@/lib/landing-fonts'

/** Applique les variables de police arabe sur <html> (chargé uniquement si locale === ar). */
export function ArabicFontLoader() {
  useEffect(() => {
    const root = document.documentElement
    const classes = [fontArabicSans.variable, fontArabicDisplay.variable]
    root.classList.add(...classes)
    return () => root.classList.remove(...classes)
  }, [])

  return null
}
