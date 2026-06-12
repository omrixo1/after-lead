import { useEffect } from 'react'

import { PublicStorefrontProvider } from '@/context/PublicStorefrontContext'
import { isSectionEditorHidden } from '@/lib/section-visibility'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { themeToCssVars } from '@/lib/theme-style'
import { loadThemeFonts } from '@/theme/fonts'
import type { Template, Theme } from '@/types'

type StorefrontRendererProps = {
  template: Template
  theme: Theme
  className?: string
  /** Sous-domaine boutique pour les appels `/public/*` (aperçu marchand). */
  storefrontSubdomain?: string | null
}

export function StorefrontRenderer({
  template,
  theme,
  className,
  storefrontSubdomain,
}: StorefrontRendererProps) {
  useEffect(() => {
    loadThemeFonts(theme.fonts.heading, theme.fonts.body)
  }, [theme.fonts.heading, theme.fonts.body])

  return (
    <PublicStorefrontProvider subdomain={storefrontSubdomain}>
      <div
        className={className ? `store-canvas ${className}` : 'store-canvas'}
        style={themeToCssVars(theme)}
        data-store-button-style={theme.buttonStyle}
      >
        {template.sections.map((section) => {
          if (isSectionEditorHidden(section.props)) return null
          const entry = SECTION_REGISTRY[section.type as SectionType]
          if (!entry) return null
          const { Component } = entry
          return (
            <Component
              key={section.id}
              props={section.props}
              blocks={section.blocks}
              theme={theme}
              mode="preview"
            />
          )
        })}
      </div>
    </PublicStorefrontProvider>
  )
}
