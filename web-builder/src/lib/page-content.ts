import {
  parseHeaderNavItems,
  serializeHeaderNavItems,
} from '@/lib/nav-link'
import { migrateHeroSectionToRichHero } from '@/lib/migrate-hero'
import { defaultTheme } from '@/lib/theme-style'
import type { EditorStore } from '@/store'
import type { Section, Template, Theme } from '@/types'

/** Forme persistée côté API — une page = ses sections uniquement. */
export type StoredPageContent = {
  sections: Section[]
}

export type PageInitBundle = {
  sections: Section[]
  theme: Theme
  pageName?: string
}

const RUNTIME_TEMPLATE_ID = 'current-page'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

/** Extrait sections depuis { sections } ou legacy { templates, … }. */
const PLACEHOLDER_STORE_NAMES = new Set(['ma boutique', 'ma boutique tunisienne'])

/** Remplace le placeholder header/footer par le nom du site ERP. */
export function applyWebsiteNameToSections(sections: Section[], websiteName: string): Section[] {
  const name = websiteName.trim()
  if (!name) return sections

  return sections.map((section) => {
    if (section.type === 'header') {
      const current = String(section.props.storeName ?? '').trim().toLowerCase()
      if (!current || PLACEHOLDER_STORE_NAMES.has(current)) {
        return { ...section, props: { ...section.props, storeName: name } }
      }
    }
    if (section.type === 'footer') {
      const current = String(section.props.copyright ?? '').trim().toLowerCase()
      if (!current || current === '© ma boutique' || current === 'ma boutique') {
        return { ...section, props: { ...section.props, copyright: `© ${name}` } }
      }
    }
    return section
  })
}

/** Migre appearanceMaxWidth (legacy) vers layoutWidth et retire la clé obsolète. */
export function migrateSectionLayoutProps(
  props: Record<string, unknown>,
): Record<string, unknown> {
  const next = { ...props }
  if (!('appearanceMaxWidth' in next)) return next

  if (next.layoutWidth == null || next.layoutWidth === '') {
    next.layoutWidth = 'boxed'
  }
  delete next.appearanceMaxWidth
  return next
}

function migrateBlockProps(props: Record<string, unknown>): Record<string, unknown> {
  const next = { ...props }
  if ('appearanceMaxWidth' in next) {
    delete next.appearanceMaxWidth
  }
  return next
}

function migrateHeaderNavProps(props: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(props.navItems)) return props
  const navItems = parseHeaderNavItems(props.navItems)
  if (navItems.length === 0) return props
  return { ...props, navItems: serializeHeaderNavItems(navItems) }
}

export function migrateSection(section: Section): Section {
  const normalized =
    section.type === 'hero' ? migrateHeroSectionToRichHero(section) : section

  const props = migrateSectionLayoutProps(
    isRecord(normalized.props) ? normalized.props : {},
  )
  const migratedProps =
    normalized.type === 'header' ? migrateHeaderNavProps(props) : props

  return {
    ...normalized,
    props: migratedProps,
    blocks: (normalized.blocks ?? []).map((block) => ({
      ...block,
      props: migrateBlockProps(isRecord(block.props) ? block.props : {}),
    })),
  }
}

export function normalizeStoredSections(raw: unknown): Section[] {
  let sections: Section[] = []
  if (!isRecord(raw)) return []
  if (Array.isArray(raw.sections)) {
    sections = raw.sections as Section[]
  } else if (Array.isArray(raw.templates) && raw.templates.length > 0) {
    const first = raw.templates[0] as { sections?: Section[] }
    if (Array.isArray(first?.sections)) sections = first.sections
  }
  return sections.map(migrateSection)
}

export function coerceTheme(raw: unknown): Theme {
  if (!isRecord(raw)) return defaultTheme
  const colors = isRecord(raw.colors) ? raw.colors : {}
  const fonts = isRecord(raw.fonts) ? raw.fonts : {}
  return {
    ...defaultTheme,
    ...raw,
    colors: { ...defaultTheme.colors, ...colors } as Theme['colors'],
    fonts: {
      heading: typeof fonts.heading === 'string' ? fonts.heading : defaultTheme.fonts.heading,
      body: typeof fonts.body === 'string' ? fonts.body : defaultTheme.fonts.body,
    },
    fontScale:
      raw.fontScale === 'compact' || raw.fontScale === 'spacious' || raw.fontScale === 'normal'
        ? raw.fontScale
        : defaultTheme.fontScale,
    spacing:
      raw.spacing === 'tight' || raw.spacing === 'roomy' || raw.spacing === 'normal'
        ? raw.spacing
        : defaultTheme.spacing,
    buttonStyle:
      raw.buttonStyle === 'solid' || raw.buttonStyle === 'outline' || raw.buttonStyle === 'soft'
        ? raw.buttonStyle
        : defaultTheme.buttonStyle,
    baseFontSize:
      typeof raw.baseFontSize === 'number' ? raw.baseFontSize : defaultTheme.baseFontSize,
    headingScale:
      typeof raw.headingScale === 'number' ? raw.headingScale : defaultTheme.headingScale,
    radius: typeof raw.radius === 'number' ? raw.radius : defaultTheme.radius,
  }
}

export function bundleToEditorState(bundle: PageInitBundle): {
  templates: Template[]
  activeTemplateId: string
  theme: Theme
} {
  const templateId = RUNTIME_TEMPLATE_ID
  return {
    templates: [
      {
        id: templateId,
        name: bundle.pageName ?? 'Page',
        sections: bundle.sections,
      },
    ],
    activeTemplateId: templateId,
    theme: coerceTheme(bundle.theme),
  }
}

export function editorStateToStoredContent(state: Pick<EditorStore, 'templates' | 'activeTemplateId'>): StoredPageContent {
  const template = state.templates.find((t) => t.id === state.activeTemplateId)
  return { sections: template?.sections ?? [] }
}
