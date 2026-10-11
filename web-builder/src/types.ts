export type DeviceMode = 'desktop' | 'mobile'

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'color'
  | 'image'
  | 'toggle'
  | 'list'
  | 'font'
  | 'slider'
  | 'spacing'
  | 'align'
  | 'productSource'

export type FieldSchema = {
  key: string
  label: string
  type: FieldType
  placeholder?: string
  options?: { label: string; value: string }[]
  subfields?: FieldSchema[]
  itemLabel?: string
  /** Groupe UI : content | appearance */
  group?: string
  /** Champ couleur lié au thème (theme:*) */
  themeToken?: boolean
  defaultToken?: string
  min?: number
  max?: number
  step?: number
  unit?: string
  /** Types acceptés pour les champs image (attribut accept du file picker) */
  accept?: string
  /** Contrôles couleur / taille / graisse dans l’inspecteur (défaut : oui pour texte). */
  textStyle?: boolean
}

export type Block = {
  id: string
  type: string
  props: Record<string, unknown>
}

export type Section = {
  id: string
  type: string
  props: Record<string, unknown>
  blocks: Block[]
}

export type Template = {
  id: string
  name: string
  sections: Section[]
}

export type ThemeColors = {
  primary: string
  secondary: string
  background: string
  surface: string
  text: string
  textMuted: string
  border: string
  success: string
}

export type Theme = {
  colors: ThemeColors
  fonts: { heading: string; body: string }
  fontScale: 'compact' | 'normal' | 'spacious'
  baseFontSize: number
  headingScale: number
  radius: number
  spacing: 'tight' | 'normal' | 'roomy'
  buttonStyle: 'solid' | 'outline' | 'soft'
}

export type Selection =
  | { kind: 'section'; id: string; fieldKey?: string; listIndex?: number }
  | { kind: 'block'; sectionId: string; id: string }
  | { kind: 'theme' }

export type PageContext = {
  websiteId: string
  pageId: string
}

export type EditorState = {
  templates: Template[]
  activeTemplateId: string
  selected: Selection | null
  device: DeviceMode
  theme: Theme
  pageContext: PageContext | null
}

export type SectionComponentProps = {
  props: Record<string, unknown>
  blocks: Block[]
  theme: Theme
  mode: 'editor' | 'preview'
  selectedBlockId?: string | null
  onSelectBlock?: (blockId: string) => void
  selectedFieldKey?: string | null
  selectedListIndex?: number | null
  onSelectField?: (fieldKey: string, listIndex?: number) => void
}

export type BlockComponentProps = {
  props: Record<string, unknown>
  theme: Theme
  mode: 'editor' | 'preview'
}
